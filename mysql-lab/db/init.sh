# Sourced by the MySQL image only on first boot. Passwords are random hex from start.sh.
docker_process_sql <<SQL
CREATE DATABASE lesson;
CREATE DATABASE workbook;
CREATE USER 'reader'@'%' IDENTIFIED BY '$LAB_READER';
CREATE USER 'writer'@'%' IDENTIFIED BY '$LAB_WRITER';
GRANT SELECT ON lesson.* TO 'reader'@'%';
GRANT ALL ON workbook.* TO 'writer'@'%';
USE lesson;
SOURCE /seed.sql
USE shop;
SOURCE /seed.sql
SQL
