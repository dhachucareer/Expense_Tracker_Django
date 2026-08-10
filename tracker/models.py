from django.db import models
from django.contrib.auth.models import User

class Expense(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='expenses')
    date = models.DateField()
    category = models.CharField(max_length=100)
    description = models.CharField(max_length=255)
    amount = models.IntegerField()
    shop = models.CharField(max_length=255, blank=True, null=True)
    product_id = models.IntegerField(blank=True, null=True)
    product_name = models.CharField(max_length=255, blank=True, null=True)
    quantity = models.FloatField(blank=True, null=True)
    unit = models.CharField(max_length=50, blank=True, null=True)

    def __str__(self):
        return f"{self.user.username} - {self.date} - {self.category} - {self.amount}"


class Borrow(models.Model):
    TYPE_CHOICES = [
        ('borrowed', 'Borrowed'),
        ('lend', 'Lend'),
    ]
    STATUS_CHOICES = [
        ('Pending', 'Pending'),
        ('Settled', 'Settled'),
    ]

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='borrows')
    borrow_type = models.CharField(max_length=20, choices=TYPE_CHOICES, default='borrowed')
    person = models.CharField(max_length=100)
    amount = models.FloatField()
    date = models.DateField()
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='Pending')
    note = models.CharField(max_length=255, blank=True, null=True)

    def __str__(self):
        return f"{self.user.username} - {self.borrow_type.capitalize()} - {self.person} - {self.amount}"

