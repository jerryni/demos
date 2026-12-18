package com.example.books.service;

import com.example.books.entity.Book;
import com.example.books.mapper.BookMapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Duration;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;

@Slf4j
@Service
@RequiredArgsConstructor
public class BookService {
    private final BookMapper bookMapper;
    private final StringRedisTemplate redis;
    private final ObjectMapper json;

    public Book findById(Long id) throws JsonProcessingException {
        String key = "book:" + id;
        String cached = redis.opsForValue().get(key);
        if (cached != null) {
            log.info("Redis 命中 id={}", id);
            return json.readValue(cached, Book.class);
        }

        log.info("MySQL 查询 id={}", id);
        Book book = bookMapper.selectById(id);
        if (book != null) {
            redis.opsForValue().set(key, json.writeValueAsString(book),
                    Duration.ofSeconds(60));
        }
        return book;
    }
}