-- =====================================================================
-- Migración 003: Integridad referencial, longitudes VARCHAR,
-- real_amount nullable en budget_expenses e índices operativos
-- =====================================================================

-- 1. Tabla de medios de pago por usuario (antes creada con DDL en runtime)
CREATE TABLE IF NOT EXISTS payment_methods (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  name VARCHAR(100) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_user_payment_method (user_id, name),
  CONSTRAINT fk_payment_methods_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE payment_methods
  MODIFY COLUMN name VARCHAR(100) NOT NULL;

-- 2. Tabla de reglas de recurrencia (antes creada con DDL en runtime)
CREATE TABLE IF NOT EXISTS expense_recurrences (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  category_id INT NULL,
  concept VARCHAR(255) NOT NULL,
  budget_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  payment_method VARCHAR(100) DEFAULT '',
  frequency VARCHAR(20) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_recurrences_user (user_id),
  CONSTRAINT fk_recurrences_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_recurrences_category FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE expense_recurrences
  MODIFY COLUMN payment_method VARCHAR(100) DEFAULT '';

-- 3. Alinear longitud de users.name con validador Zod (max 150)
ALTER TABLE users
  MODIFY COLUMN name VARCHAR(150) NOT NULL;

-- 4. Permitir real_amount NULL (pendiente de pago) distinto de 0.00 (pagado en $0)
ALTER TABLE budget_expenses
  MODIFY COLUMN real_amount DECIMAL(12,2) NULL DEFAULT NULL,
  MODIFY COLUMN category_id INT NULL,
  MODIFY COLUMN payment_method VARCHAR(100) DEFAULT '';

ALTER TABLE extra_expenses
  MODIFY COLUMN category_id INT NULL,
  MODIFY COLUMN payment_method VARCHAR(100) DEFAULT '';
