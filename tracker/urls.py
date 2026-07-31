from django.urls import path
from . import views

urlpatterns = [
    path('', views.index_view, name='index'),

    path('api/expenses/', views.api_expenses, name='api_expenses'),
    path('api/expenses/<int:pk>/', views.api_expense_detail, name='api_expense_detail'),

    path('api/borrows/', views.api_borrows, name='api_borrows'),
    path('api/borrows/<int:pk>/', views.api_borrow_detail, name='api_borrow_detail'),

    path('api/reports/', views.api_reports, name='api_reports'),
    path('api/products/', views.api_products, name='api_products'),
]