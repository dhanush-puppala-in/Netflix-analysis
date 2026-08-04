{% snapshot snap_tags %}

{{
   config(
       target_database='MOVIELENS',
       target_schema='snapshorts',
       unique_key=['user_id','tag','movie_id'],
       invalidate_hard_deletes=True,
       strategy='timestamp',
       updated_at='tag_timestamp',
   )
}}
SELECT
{{dbt_utils.generate_surrogate_key(['user_id','tag','movie_id'])}} as row_key,
  user_id,
  movie_id,
  tag,
  CAST(tag_timestamp AS TIMESTAMP) AS tag_timestamp
FROM {{ref('src_tags')}} 
LIMIT 100

{% endsnapshot %}   