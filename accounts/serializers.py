from django.contrib.auth.models import User
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.validators import UnicodeUsernameValidator
from django.core.exceptions import ValidationError
from rest_framework import serializers


name_rules = UnicodeUsernameValidator(message="Use only letters, numbers and @ . + - _ (no spaces).")

# One short message per rule, the most important first. The words before the colon are Django's names for the rules.
PASSWORD_MESSAGES = {
    "password_too_short": "Too short: use at least 8 characters.",
    "password_too_similar": "Too similar to your name.",
    "password_entirely_numeric": "Add some letters, not only numbers.",
    "password_too_common": "Too easy to guess: many people use this one.",
}


def password_message(error):
    """The one thing to fix first. A password can break several rules, and Django sends a sentence for each."""
    broken_rules = {e.code for e in error.error_list}
    for rule, message in PASSWORD_MESSAGES.items():
        if rule in broken_rules:
            return message
    return error.messages[0]  # a rule we have no words for


class SignupSerializer(serializers.Serializer):
    """Checks the name and password of a new user."""

    username = serializers.CharField(min_length=3, max_length=30, validators=[name_rules])
    # Spaces at the ends of a password are part of it, so don't cut them off.
    password = serializers.CharField(max_length=128, trim_whitespace=False)

    def validate_username(self, username):
        # iexact ignores big and small letters: "Guja" and "guja" would be too easy to mix up.
        if User.objects.filter(username__iexact=username).exists():
            raise serializers.ValidationError("This name is already taken.")
        return username

    def validate(self, data):
        # The rules are in settings.py: at least 8 characters, not common, not only numbers, not like the name.
        try:
            validate_password(data["password"], user=User(username=data["username"]))
        except ValidationError as error:
            raise serializers.ValidationError({"password": [password_message(error)]})
        return data


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=150)
    password = serializers.CharField(max_length=128, trim_whitespace=False)
