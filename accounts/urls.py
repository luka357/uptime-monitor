from django.urls import path

from . import github, views

urlpatterns = [
    path("me/", views.me),
    path("signup/", views.signup_view),
    path("login/", views.login_view),
    path("logout/", views.logout_view),
    path("github/", github.start),
    path("github/connect/", github.connect),
    path("github/callback/", github.callback),
]
