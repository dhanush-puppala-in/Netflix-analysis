WITH src_movies AS(
    SELECT * FROM {{ref ('src_movies')}}
)
SELECT 
   movie_id,
   INITCAP((title)) AS movie_title,
   SPLIT(genres,'|') AS genres_array,
   genres
FROM src_movies