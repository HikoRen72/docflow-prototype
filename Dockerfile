FROM php:8.3-apache

ENV DOCFLOW_DEMO_MODE=1
ENV DOCFLOW_DATA_DIR=/tmp/docflow-private

WORKDIR /var/www/html
COPY . /var/www/html

EXPOSE 10000

CMD ["sh", "-c", "sed -i \"s/Listen 80/Listen ${PORT:-10000}/\" /etc/apache2/ports.conf && sed -i \"s/<VirtualHost \\*:80>/<VirtualHost *:${PORT:-10000}>/\" /etc/apache2/sites-available/000-default.conf && apache2-foreground"]
