ALTER TABLE contacts
    ADD COLUMN birth_year SMALLINT UNSIGNED NULL AFTER date_of_birth,
    ADD COLUMN birth_year_estimated TINYINT(1) NOT NULL DEFAULT 0 AFTER birth_year;
