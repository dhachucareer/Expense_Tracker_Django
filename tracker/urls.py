from django.urls import path
from . import views

urlpatterns = [
    path('', views.index_view, name='index'),
    path('login/', views.login_view, name='login'),
    path('logout/', views.logout_view, name='logout'),
    path('api/auth/google/', views.google_auth_api, name='google_auth_api'),
    path('api/auth/login/', views.email_login_api, name='email_login_api'),
    path('api/auth/register/', views.email_register_api, name='email_register_api'),

    path('api/expenses/', views.api_expenses, name='api_expenses'),
    path('api/expenses/<int:pk>/', views.api_expense_detail, name='api_expense_detail'),

    path('api/borrows/', views.api_borrows, name='api_borrows'),
    path('api/borrows/<int:pk>/', views.api_borrow_detail, name='api_borrow_detail'),

    path('api/reports/', views.api_reports, name='api_reports'),
    path('api/products/', views.api_products, name='api_products'),
]