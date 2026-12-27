# The recipe for the backend image: Python, our packages, our code.

# A small Linux with Python already installed.
FROM python:3.14-slim

# Show log lines at once, and don't write .pyc files.
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1

# All following commands run in this folder inside the image.
WORKDIR /app

# Packages first, code second: Docker reuses every step until something in it changes.
# So changing our code doesn't install all packages again.
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY manage.py .
COPY config config
COPY accounts accounts
COPY monitor monitor

# Gather the admin's CSS and JS in one folder. Django needs some key to start; this one is used only here.
RUN SECRET_KEY=only-for-this-build python manage.py collectstatic --noinput

# Don't run as root: if someone breaks into the app, they can do less.
RUN useradd --no-create-home app
USER app

# What a container does when it starts: update the tables, then run Django.
# If the tables can't be updated, it stops here. Hosts like Render choose the port with PORT.
# timeout: one run-checks request may wait 10 seconds for every slow site.
CMD ["sh", "-c", "python manage.py migrate --noinput && exec gunicorn config.wsgi --bind 0.0.0.0:${PORT:-8000} --workers 2 --timeout 120 --no-control-socket"]
