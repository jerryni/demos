CREATE TABLE IF NOT EXISTS book (
                                    id BIGINT PRIMARY KEY AUTO_INCREMENT,
                                    title VARCHAR(100) NOT NULL,
    author VARCHAR(60) NOT NULL
    ) CHARACTER SET utf8mb4;

INSERT INTO book (id, title, author)
VALUES (1, '三体', '刘慈欣'), (2, '活着', '余华')
    ON DUPLICATE KEY UPDATE id = id;

SELECT id, title, author FROM book ORDER BY id;