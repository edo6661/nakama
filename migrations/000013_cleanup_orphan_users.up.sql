-- tenant deletes before fix 12 left logins without any membership; they block email reuse on tenant create.
DELETE FROM users u
WHERE u.is_super_admin = FALSE
  AND NOT EXISTS (SELECT 1 FROM user_companies uc WHERE uc.user_id = u.id);
