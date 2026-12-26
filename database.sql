CREATE DATABASE IF NOT EXISTS `bricks_db` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `bricks_db`;

CREATE TABLE IF NOT EXISTS `settings` (
    `id` INT PRIMARY KEY DEFAULT 1,
    `kiln_name` VARCHAR(150) NOT NULL DEFAULT 'الحمد برکس کمپنی (اینٹوں کا بھٹہ)',
    `owner_name` VARCHAR(120) NOT NULL DEFAULT 'حاجی محمد اسلم',
    `phone` VARCHAR(30) NOT NULL DEFAULT '0300-1234567',
    `pin_code` VARCHAR(10) NOT NULL DEFAULT '1234',
    `opening_cash` DECIMAL(14,2) NOT NULL DEFAULT 150000.00,
    `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `settings` (`id`, `kiln_name`, `owner_name`, `phone`, `opening_cash`)
VALUES (1, 'الحمد برکس کمپنی (اینٹوں کا بھٹہ)', 'حاجی محمد اسلم', '0300-1234567', 150000.00);

CREATE TABLE IF NOT EXISTS `brick_stock` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `grade_key` VARCHAR(30) NOT NULL UNIQUE,
    `grade_label` VARCHAR(80) NOT NULL,
    `quantity` INT NOT NULL DEFAULT 0,
    `default_rate_per_1000` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `brick_stock` (`grade_key`, `grade_label`, `quantity`, `default_rate_per_1000`) VALUES
('kachi', 'کچی اینٹ', 45000, 0.00),
('awwal', 'اول اینٹ', 32000, 16500.00),
('doem', 'دوئم اینٹ', 18500, 14000.00),
('soem', 'سوئم / کھنگر', 9000, 11000.00),
('rora', 'روڑا / ٹکڑا', 5000, 7500.00);

CREATE TABLE IF NOT EXISTS `customers` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `name` VARCHAR(120) NOT NULL,
    `phone` VARCHAR(30) DEFAULT '',
    `address` VARCHAR(200) DEFAULT '',
    `balance` DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `customers` (`name`, `phone`, `address`, `balance`) VALUES
('چوہدری رشید ٹھیکیدار', '0301-5544332', 'چک نمبر 45', 45000.00),
('ملک عمران بلڈرز', '0321-7788990', 'مین بازار', 28000.00),
('حافظ طارق ہارڈویئر', '0333-1122334', 'نیا اڈا', 0.00);

CREATE TABLE IF NOT EXISTS `workers` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `name` VARCHAR(120) NOT NULL,
    `role` VARCHAR(60) NOT NULL,
    `phone` VARCHAR(30) DEFAULT '',
    `pay_type` ENUM('monthly', 'piece') NOT NULL DEFAULT 'piece',
    `rate` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    `peshgi_balance` DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    `earned_balance` DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `workers` (`name`, `role`, `phone`, `pay_type`, `rate`, `peshgi_balance`, `earned_balance`) VALUES
('بشیر احمد', 'پتھیر (کچی اینٹ)', '0302-1112223', 'piece', 1400.00, 15000.00, 22400.00),
('مشتاق علی', 'جلائی والا', '0304-3334445', 'monthly', 35000.00, 5000.00, 35000.00),
('سلیم خان', 'نکاسی والا', '0305-5556667', 'piece', 900.00, 8000.00, 14400.00),
('اکرم منشی', 'منشی / حساب کتاب', '0300-8889991', 'monthly', 40000.00, 0.00, 40000.00);

CREATE TABLE IF NOT EXISTS `production_logs` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `type` ENUM('pather', 'nikasi') NOT NULL,
    `grade_key` VARCHAR(30) NOT NULL,
    `quantity` INT NOT NULL,
    `worker_id` INT NULL,
    `note` VARCHAR(255) DEFAULT '',
    `entry_date` DATE NOT NULL,
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (`worker_id`) REFERENCES `workers`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `production_logs` (`type`, `grade_key`, `quantity`, `worker_id`, `note`, `entry_date`) VALUES
('pather', 'kachi', 16000, 1, 'ہفتہ وار کچی اینٹ', CURDATE()),
('nikasi', 'awwal', 12000, 3, 'چیمبر نمبر 4 نکاسی', CURDATE());

CREATE TABLE IF NOT EXISTS `sales` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `customer_id` INT NULL,
    `customer_name` VARCHAR(120) NOT NULL,
    `grade_key` VARCHAR(30) NOT NULL,
    `grade_label` VARCHAR(80) NOT NULL,
    `quantity` INT NOT NULL,
    `rate_per_1000` DECIMAL(12,2) NOT NULL,
    `transport_fee` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    `total_amount` DECIMAL(14,2) NOT NULL,
    `paid_amount` DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    `due_amount` DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    `sale_type` ENUM('cash', 'credit') NOT NULL DEFAULT 'cash',
    `gate_pass_no` VARCHAR(30) DEFAULT '',
    `vehicle_no` VARCHAR(50) DEFAULT '',
    `driver_name` VARCHAR(80) DEFAULT '',
    `note` VARCHAR(255) DEFAULT '',
    `sale_date` DATE NOT NULL,
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `sales` (`customer_id`, `customer_name`, `grade_key`, `grade_label`, `quantity`, `rate_per_1000`, `transport_fee`, `total_amount`, `paid_amount`, `due_amount`, `sale_type`, `note`, `sale_date`) VALUES
(1, 'چوہدری رشید ٹھیکیدار', 'awwal', 'اول اینٹ', 5000, 16500.00, 2500.00, 85000.00, 40000.00, 45000.00, 'credit', '2 ٹرالی اول اینٹ', CURDATE()),
(NULL, 'نقد گاہک (مقامی)', 'doem', 'دوئم اینٹ', 2000, 14000.00, 1000.00, 29000.00, 29000.00, 0.00, 'cash', 'فوری نقد فروخت', CURDATE());

CREATE TABLE IF NOT EXISTS `customer_payments` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `customer_id` INT NOT NULL,
    `amount` DECIMAL(14,2) NOT NULL,
    `note` VARCHAR(255) DEFAULT '',
    `payment_date` DATE NOT NULL,
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `worker_transactions` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `worker_id` INT NOT NULL,
    `tx_type` ENUM('peshgi', 'work', 'salary_paid') NOT NULL,
    `quantity` INT NOT NULL DEFAULT 0,
    `amount` DECIMAL(14,2) NOT NULL,
    `note` VARCHAR(255) DEFAULT '',
    `tx_date` DATE NOT NULL,
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (`worker_id`) REFERENCES `workers`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `worker_transactions` (`worker_id`, `tx_type`, `quantity`, `amount`, `note`, `tx_date`) VALUES
(1, 'peshgi', 0, 15000.00, 'راشن اور گھر کے لیے پیشگی', CURDATE()),
(1, 'work', 16000, 22400.00, '16 ہزار کچی اینٹ بنائی', CURDATE()),
(3, 'peshgi', 0, 8000.00, 'ہفتہ وار پیشگی', CURDATE());

CREATE TABLE IF NOT EXISTS `expenses` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `category` VARCHAR(60) NOT NULL,
    `title` VARCHAR(150) NOT NULL,
    `amount` DECIMAL(14,2) NOT NULL,
    `note` VARCHAR(255) DEFAULT '',
    `expense_date` DATE NOT NULL,
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `expenses` (`category`, `title`, `amount`, `note`, `expense_date`) VALUES
('کوئلہ', 'کوئلہ 5 ٹن گاڑی', 185000.00, 'بھٹہ جلائی کے لیے', CURDATE()),
('ڈیزل', 'جنریٹر اور ٹریکٹر ڈیزل', 12500.00, 'پمپ سے ڈیزل', CURDATE()),
('مرمت', 'پانی کی موٹر مرمت', 4500.00, 'بجلی مستری کو دیے', CURDATE());

CREATE TABLE IF NOT EXISTS `accounts` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `name` VARCHAR(100) NOT NULL,
    `type` ENUM('cash','bank','mobile') NOT NULL DEFAULT 'cash',
    `opening_balance` DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    `balance` DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `accounts` (`id`, `name`, `type`, `opening_balance`, `balance`) VALUES
(1, 'نقد گلہ (کیش)', 'cash', 150000.00, 150000.00),
(2, 'بینک اکاؤنٹ', 'bank', 0.00, 0.00),
(3, 'جاز کیش / ایزی پیسہ', 'mobile', 0.00, 0.00);

CREATE TABLE IF NOT EXISTS `account_transactions` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `account_id` INT NOT NULL,
    `tx_type` ENUM('in','out') NOT NULL,
    `amount` DECIMAL(14,2) NOT NULL,
    `note` VARCHAR(255) DEFAULT '',
    `tx_date` DATE NOT NULL,
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sales_returns` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `sale_id` INT NULL,
    `customer_id` INT NULL,
    `customer_name` VARCHAR(120) NOT NULL,
    `grade_key` VARCHAR(30) NOT NULL,
    `grade_label` VARCHAR(80) NOT NULL,
    `quantity` INT NOT NULL,
    `rate_per_1000` DECIMAL(12,2) NOT NULL,
    `total_amount` DECIMAL(14,2) NOT NULL,
    `cash_refund` DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    `note` VARCHAR(255) DEFAULT '',
    `return_date` DATE NOT NULL,
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (`sale_id`) REFERENCES `sales`(`id`) ON DELETE SET NULL,
    FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
