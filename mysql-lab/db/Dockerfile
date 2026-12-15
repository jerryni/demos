FROM mysql:8.4
COPY --chmod=0644 init.sh /docker-entrypoint-initdb.d/01-init.sh
COPY --chmod=0644 seed.sql /seed.sql
