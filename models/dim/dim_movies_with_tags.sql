{{config(materialized = 'ephemeral')}}

WITH movies AS(
    SELECT * FROM {{ref('src_movies')}}
),

tags AS(
    SELECT * FROM {{ref('src_genome_tags')}}
),

scores AS (
    SELECT * FROM {{ref('src_genome_score')}}
)

SELECT
  m.movie_id,
  m.title,
  m.genres,
  t.tag_name,
  s.relevance_score
FROM movies m
LEFT JOIN scores s
  ON m.movie_id = s.movie_id
LEFT JOIN tags t
  ON t.tag_id = s.tag_id