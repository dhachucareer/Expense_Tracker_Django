import json
from datetime import datetime
from django.shortcuts import render, redirect
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.db.models import Max, Min, Sum, Avg
from django.conf import settings
from django.contrib.auth import login as django_login, logout as django_logout
from django.contrib.auth.models import User
from django.contrib.auth.decorators import login_required
import os
import urllib.request

from .models import Expense, Borrow





def get_inflation_status(current_expense):
    product_id = current_expense.product_id
    shop = current_expense.shop
    if not product_id or not shop:
        return None

    # Get the latest previous expense for this product and shop (excluding current one if saved)
    query = Expense.objects.filter(user=current_expense.user, product_id=product_id, shop__iexact=shop)
    if current_expense.id:
        query = query.exclude(id=current_expense.id)
    
    previous_expense = query.order_by('-date', '-id').first()

    if previous_expense is None:
        return {
            "type": "first",
            "message": f"First price record saved for {current_expense.product_name} at {current_expense.shop}."
        }

    previous_quantity = previous_expense.quantity
    current_quantity = current_expense.quantity
    previous_amount = previous_expense.amount
    current_amount = current_expense.amount

    if previous_quantity is None or current_quantity is None or previous_quantity <= 0 or current_quantity <= 0:
        return {"type": "error", "message": "Quantity must be greater than zero."}

    previous_unit_price = previous_amount / previous_quantity
    current_unit_price = current_amount / current_quantity

    if previous_unit_price <= 0:
        return {"type": "error", "message": "Previous unit price is invalid."}

    price_difference = current_unit_price - previous_unit_price
    price_percentage = (abs(price_difference) / previous_unit_price) * 100

    result = {
        "productName": current_expense.product_name,
        "shop": current_expense.shop,
        "previousUnitPrice": previous_unit_price,
        "currentUnitPrice": current_unit_price,
        "unit": current_expense.unit,
        "percentage": round(price_percentage, 2)
    }

    # Shrinkflation
    if current_quantity < previous_quantity and current_amount >= previous_amount:
        qty_diff = previous_quantity - current_quantity
        qty_percentage = (qty_diff / previous_quantity) * 100
        result.update({
            "type": "shrinkflation",
            "message": "Shrinkflation detected!",
            "quantityReducedBy": round(qty_percentage, 2),
            "unitPriceIncreasedBy": round(price_percentage, 2)
        })
    elif price_difference > 0:
        result.update({
            "type": "inflation",
            "message": "Inflation detected!",
            "unitPriceIncreasedBy": round(price_percentage, 2)
        })
    elif price_difference < 0:
        result.update({
            "type": "reduction",
            "message": "Price reduction detected!",
            "unitPriceDecreasedBy": round(price_percentage, 2)
        })
    else:
        result.update({
            "type": "none",
            "message": "No price change."
        })

    return result

def serialize_expense(e):
    data = {
        "ID": e.id,
        "Date": e.date.strftime("%d.%m.%Y"),
        "Category": e.category,
        "Description": e.description,
        "Amount": e.amount
    }
    if e.shop:
        data["Shop"] = e.shop
    if e.product_id is not None:
        data["ProductID"] = e.product_id
        data["ProductName"] = e.product_name
        data["Quantity"] = e.quantity
        data["Unit"] = e.unit
    return data

def serialize_borrow(b):
    return {
        "ID": b.id,
        "Type": b.borrow_type,
        "Person": b.person,
        "Amount": b.amount,
        "Date": b.date.strftime("%d.%m.%Y"),
        "Status": b.status,
        "Note": b.note or ""
    }

def api_login_required(view_func):
    def _wrapped_view(request, *args, **kwargs):
        if not request.user.is_authenticated:
            return JsonResponse({"error": "Unauthorized"}, status=401)
        return view_func(request, *args, **kwargs)
    return _wrapped_view

# Renders main frontend
@login_required
def index_view(request):
    return render(request, 'tracker/index.html')

@csrf_exempt
@api_login_required
def api_expenses(request):
    if request.method == 'GET':
        expenses = Expense.objects.filter(user=request.user).order_by('id')
        return JsonResponse([serialize_expense(e) for e in expenses], safe=False)

    elif request.method == 'POST':
        try:
            data = json.loads(request.body.decode('utf-8'))
        except Exception:
            return JsonResponse({"error": "Invalid JSON"}, status=400)

        # Parse Date
        raw_date = data.get("Date", "")
        if "-" in raw_date:
            try:
                date_val = datetime.strptime(raw_date, "%Y-%m-%d").date()
            except ValueError:
                date_val = datetime.now().date()
        else:
            try:
                date_val = datetime.strptime(raw_date, "%d.%m.%Y").date()
            except ValueError:
                date_val = datetime.now().date()

        expense = Expense(
            user=request.user,
            date=date_val,
            category=data.get("Category", "General"),
            description=data.get("Description", ""),
            shop=data.get("Shop", "").strip(),
            amount=int(data.get("Amount", 0))
        )

        inflation_info = None
        if data.get("TrackPrice"):
            product_id = data.get("ProductID")
            product_name = data.get("ProductName", "").strip()
            unit = data.get("Unit", "").strip()
            quantity = float(data.get("Quantity", 1))
            shop = data.get("Shop", "").strip()

            if not product_id:
                # Generate new product ID
                max_pid = Expense.objects.filter(user=request.user).aggregate(Max('product_id'))['product_id__max'] or 0
                product_id = max_pid + 1

            expense.product_id = int(product_id)
            expense.product_name = product_name
            expense.quantity = quantity
            expense.unit = unit
            expense.shop = shop

            # Get inflation status based on historical (not yet saved) records
            inflation_info = get_inflation_status(expense)

        expense.save()

        return JsonResponse({
            "success": True,
            "expense": serialize_expense(expense),
            "inflationAlert": inflation_info
        }, status=201)

@csrf_exempt
@api_login_required
def api_expense_detail(request, pk):
    try:
        expense = Expense.objects.get(pk=pk, user=request.user)
    except Expense.DoesNotExist:
        return JsonResponse({"error": "Expense ID not found"}, status=404)

    if request.method == 'PUT':
        try:
            data = json.loads(request.body.decode('utf-8'))
        except Exception:
            return JsonResponse({"error": "Invalid JSON"}, status=400)

        if "Date" in data:
            raw_date = data["Date"]
            if "-" in raw_date:
                try:
                    expense.date = datetime.strptime(raw_date, "%Y-%m-%d").date()
                except ValueError:
                    pass
            else:
                try:
                    expense.date = datetime.strptime(raw_date, "%d.%m.%Y").date()
                except ValueError:
                    pass

        if "Category" in data:
            expense.category = data["Category"]
        if "Description" in data:
            expense.description = data["Description"]
        if "Shop" in data:
            expense.shop = data["Shop"]
        if "Amount" in data:
            expense.amount = int(data["Amount"])

        if expense.product_id is not None or data.get("TrackPrice"):
            if "ProductName" in data:
                expense.product_name = data["ProductName"]
            if "Quantity" in data:
                expense.quantity = float(data["Quantity"])
            if "Unit" in data:
                expense.unit = data["Unit"]
            if "Shop" in data:
                expense.shop = data["Shop"]

        expense.save()
        return JsonResponse({"success": True})

    elif request.method == 'DELETE':
        expense.delete()
        return JsonResponse({"success": True})

@csrf_exempt
@api_login_required
def api_borrows(request):
    if request.method == 'GET':
        borrows = Borrow.objects.filter(user=request.user).order_by('id')
        return JsonResponse([serialize_borrow(b) for b in borrows], safe=False)

    elif request.method == 'POST':
        try:
            data = json.loads(request.body.decode('utf-8'))
        except Exception:
            return JsonResponse({"error": "Invalid JSON"}, status=400)

        # Parse Date
        raw_date = data.get("Date", "")
        if "-" in raw_date:
            try:
                date_val = datetime.strptime(raw_date, "%Y-%m-%d").date()
            except ValueError:
                date_val = datetime.now().date()
        else:
            try:
                date_val = datetime.strptime(raw_date, "%d.%m.%Y").date()
            except ValueError:
                date_val = datetime.now().date()

        borrow = Borrow.objects.create(
            user=request.user,
            borrow_type=data.get("Type", "borrowed"),
            person=data.get("Person", "").strip(),
            amount=float(data.get("Amount", 0)),
            date=date_val,
            status=data.get("Status", "Pending"),
            note=data.get("Note", "").strip()
        )
        return JsonResponse({"success": True, "borrow": serialize_borrow(borrow)}, status=201)

@csrf_exempt
@api_login_required
def api_borrow_detail(request, pk):
    try:
        borrow = Borrow.objects.get(pk=pk, user=request.user)
    except Borrow.DoesNotExist:
        return JsonResponse({"error": "Borrow ID not found"}, status=404)

    if request.method == 'PUT':
        try:
            data = json.loads(request.body.decode('utf-8'))
        except Exception:
            return JsonResponse({"error": "Invalid JSON"}, status=400)

        if "Status" in data:
            borrow.status = data["Status"]
        if "Person" in data:
            borrow.person = data["Person"]
        if "Amount" in data:
            borrow.amount = float(data["Amount"])
        if "Note" in data:
            borrow.note = data["Note"]

        borrow.save()
        return JsonResponse({"success": True})

    elif request.method == 'DELETE':
        borrow.delete()
        return JsonResponse({"success": True})

@api_login_required
def api_reports(request):
    expenses = Expense.objects.filter(user=request.user)
    if not expenses.exists():
        return JsonResponse({
            "analytics": {
                "totalRecords": 0,
                "totalExpense": 0,
                "averageExpense": 0,
                "highestExpense": None,
                "lowestExpense": None
            },
            "categories": {},
            "comparison": {
                "available": False
            }
        })

    # Analytics
    total_records = expenses.count()
    total_expense = expenses.aggregate(Sum('amount'))['amount__sum'] or 0
    avg_expense = expenses.aggregate(Avg('amount'))['amount__avg'] or 0.0

    highest_exp_obj = expenses.order_by('-amount').first()
    lowest_exp_obj = expenses.order_by('amount').first()

    analytics = {
        "totalRecords": total_records,
        "totalExpense": total_expense,
        "averageExpense": round(avg_expense, 2),
        "highestExpense": serialize_expense(highest_exp_obj) if highest_exp_obj else None,
        "lowestExpense": serialize_expense(lowest_exp_obj) if lowest_exp_obj else None
    }

    # Category breakdown
    categories = {}
    for cat_data in expenses.values('category').annotate(total=Sum('amount')):
        categories[cat_data['category']] = cat_data['total']

    # Monthly comparison
    today = datetime.now()
    curr_month, curr_year = today.month, today.year
    if curr_month == 1:
        prev_month, prev_year = 12, curr_year - 1
    else:
        prev_month, prev_year = curr_month - 1, curr_year

    curr_total = Expense.objects.filter(user=request.user, date__month=curr_month, date__year=curr_year).aggregate(Sum('amount'))['amount__sum'] or 0
    prev_total = Expense.objects.filter(user=request.user, date__month=prev_month, date__year=prev_year).aggregate(Sum('amount'))['amount__sum'] or 0

    curr_cats = {}
    for cat_data in Expense.objects.filter(user=request.user, date__month=curr_month, date__year=curr_year).values('category').annotate(total=Sum('amount')):
        curr_cats[cat_data['category']] = cat_data['total']

    prev_cats = {}
    for cat_data in Expense.objects.filter(user=request.user, date__month=prev_month, date__year=prev_year).values('category').annotate(total=Sum('amount')):
        prev_cats[cat_data['category']] = cat_data['total']

    diff = curr_total - prev_total
    percentage = (abs(diff) / prev_total * 100) if prev_total > 0 else 0

    suggestion = "Start tracking continuously to get a better monthly comparison."
    curr_highest = max(curr_cats, key=curr_cats.get) if curr_cats else None
    prev_highest = max(prev_cats, key=prev_cats.get) if prev_cats else None

    if prev_total > 0 or curr_total > 0:
        if diff > 0:
            if curr_highest:
                suggestion = f"Your spending increased this month. Try reducing expenses in {curr_highest}."
            else:
                suggestion = "Your spending increased this month. Review unnecessary expenses."
        elif diff < 0:
            suggestion = "Good job! Your spending decreased compared to last month."
        else:
            suggestion = "Your spending is the same as last month. Try setting a small saving target."

    comparison = {
        "available": True,
        "currentMonthName": today.strftime("%B"),
        "previousMonthName": (datetime(curr_year, prev_month, 1)).strftime("%B"),
        "currentTotal": curr_total,
        "previousTotal": prev_total,
        "difference": abs(diff),
        "percentage": round(percentage, 2),
        "increased": diff > 0,
        "decreased": diff < 0,
        "suggestion": suggestion,
        "currentHighestCategory": curr_highest,
        "currentHighestAmount": curr_cats[curr_highest] if curr_highest else 0,
        "previousHighestCategory": prev_highest,
        "previousHighestAmount": prev_cats[prev_highest] if prev_highest else 0
    }

    return JsonResponse({
        "analytics": analytics,
        "categories": categories,
        "comparison": comparison
    })

@api_login_required
def api_products(request):
    seen = set()
    products = []
    # Fetch unique products
    for e in Expense.objects.filter(user=request.user, product_id__isnull=False).order_by('product_id'):
        if e.product_id not in seen:
            seen.add(e.product_id)
            products.append({
                "ProductID": e.product_id,
                "ProductName": e.product_name,
                "Unit": e.unit
            })
    return JsonResponse(products, safe=False)

# AUTHENTICATION VIEWS

def login_view(request):
    if request.user.is_authenticated:
        return redirect('/')
    context = {
        'google_client_id': getattr(settings, 'GOOGLE_CLIENT_ID', ''),
        'allow_demo_login': getattr(settings, 'ALLOW_DEMO_LOGIN', False),
    }
    return render(request, 'tracker/login.html', context)

def logout_view(request):
    django_logout(request)
    return redirect('/login/')

@csrf_exempt
def google_auth_api(request):
    if request.method != 'POST':
        return JsonResponse({"error": "Method not allowed"}, status=405)
    try:
        data = json.loads(request.body.decode('utf-8'))
        credential = data.get("credential")
    except Exception:
        return JsonResponse({"error": "Invalid request body"}, status=400)
        
    if not credential:
        return JsonResponse({"error": "Missing credential"}, status=400)
        
    # Verify token by sending a request to google API tokeninfo
    try:
        url = f"https://oauth2.googleapis.com/tokeninfo?id_token={credential}"
        req = urllib.request.Request(url, method='GET')
        with urllib.request.urlopen(req, timeout=5) as response:
            res_data = json.loads(response.read().decode('utf-8'))
            
        client_id = getattr(settings, 'GOOGLE_CLIENT_ID', '')
        if client_id and res_data.get('aud') != client_id:
            return JsonResponse({"error": "Audience mismatch"}, status=400)
            
        email = res_data.get('email')
        if not email:
            return JsonResponse({"error": "Email not found in token"}, status=400)
            
        first_name = res_data.get('given_name', '')
        last_name = res_data.get('family_name', '')
        username = email.split('@')[0]
        
        base_username = username
        counter = 1
        while User.objects.filter(username=username).exists():
            existing_user = User.objects.filter(username=username).first()
            if existing_user and existing_user.email == email:
                break
            username = f"{base_username}{counter}"
            counter += 1
            
        user, created = User.objects.get_or_create(email=email, defaults={
            'username': username,
            'first_name': first_name,
            'last_name': last_name
        })
        
        django_login(request, user)
        return JsonResponse({"success": True, "user": {"email": user.email, "username": user.username}})
    except Exception as e:
        return JsonResponse({"error": f"Authentication failed: {str(e)}"}, status=400)

@csrf_exempt
def email_login_api(request):
    if request.method != 'POST':
        return JsonResponse({"error": "Method not allowed"}, status=405)
    try:
        data = json.loads(request.body.decode('utf-8'))
        email = data.get("email", "").strip()
        password = data.get("password", "")
    except Exception:
        return JsonResponse({"error": "Invalid request body"}, status=400)

    if not email or not password:
        return JsonResponse({"error": "Email and password are required"}, status=400)

    try:
        user = User.objects.get(email=email)
    except User.DoesNotExist:
        return JsonResponse({"error": "No user found with this email. Please sign up first."}, status=400)

    from django.contrib.auth import authenticate
    authenticated_user = authenticate(username=user.username, password=password)
    if authenticated_user is not None:
        django_login(request, authenticated_user)
        return JsonResponse({"success": True, "user": {"email": authenticated_user.email, "username": authenticated_user.username}})
    else:
        return JsonResponse({"error": "Invalid password"}, status=400)

@csrf_exempt
def email_register_api(request):
    if request.method != 'POST':
        return JsonResponse({"error": "Method not allowed"}, status=405)
    try:
        data = json.loads(request.body.decode('utf-8'))
        email = data.get("email", "").strip()
        password = data.get("password", "")
        username = data.get("username", "").strip()
    except Exception:
        return JsonResponse({"error": "Invalid request body"}, status=400)

    if not email or not password:
        return JsonResponse({"error": "Email and password are required"}, status=400)

    if not username:
        username = email.split('@')[0]

    if User.objects.filter(email=email).exists():
        return JsonResponse({"error": "User with this email already exists"}, status=400)

    # Ensure username is unique
    base_username = username
    counter = 1
    while User.objects.filter(username=username).exists():
        username = f"{base_username}{counter}"
        counter += 1

    user = User.objects.create_user(username=username, email=email, password=password)
    django_login(request, user)
    return JsonResponse({"success": True, "user": {"email": user.email, "username": user.username}})


