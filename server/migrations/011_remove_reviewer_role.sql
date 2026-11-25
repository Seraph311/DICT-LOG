ALTER TABLE users DROP CONSTRAINT users_role_check;

UPDATE users
SET role = 'front_desk'
WHERE role = 'reviewer';

ALTER TABLE users
ADD CONSTRAINT users_role_check
CHECK (role IN ('front_desk', 'administrator'));
