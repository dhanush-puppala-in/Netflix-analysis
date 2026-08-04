WITH raw_genome_scores AS(
    SELECT * FROM {{source('netflix','r_genome_scores')}}
) 
SELECT 
   movieId AS movie_id,
   tagId AS tag_id,
   relevance AS relevance_score
FROM raw_genome_scores
 