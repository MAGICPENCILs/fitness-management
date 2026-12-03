-- Schema-only baseline generated from f300a7b2d56fc95eebb3c16710b37a83c34c6af6.
-- Apply only to a fresh database before the Drizzle migration journal starts at 0000.

CREATE TABLE `members` (
	`id` int AUTO_INCREMENT NOT NULL,
	`member_code` varchar(20) NOT NULL,
	`first_name` varchar(100) NOT NULL,
	`last_name` varchar(100) NOT NULL,
	`id_card` varchar(13),
	`phone` varchar(20),
	`email` varchar(100),
	`birth_date` date,
	`gender` enum('MALE','FEMALE','OTHER'),
	`address` text,
	`photo_url` varchar(255),
	`status` enum('ACTIVE','EXPIRED','FROZEN','SUSPENDED','CANCELLED') NOT NULL DEFAULT 'ACTIVE',
	`note` text,
	`created_at` timestamp DEFAULT (now()),
	`updated_at` timestamp DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `members_id` PRIMARY KEY(`id`),
	CONSTRAINT `members_member_code_unique` UNIQUE(`member_code`),
	CONSTRAINT `members_id_card_unique` UNIQUE(`id_card`)
);

CREATE TABLE `packages` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(100) NOT NULL,
	`description` text,
	`type` enum('DAILY','MONTHLY','QUARTERLY','SEMI_ANNUAL','ANNUAL','CUSTOM') NOT NULL,
	`duration_days` int NOT NULL,
	`price` decimal(10,2) NOT NULL,
	`is_active` boolean NOT NULL DEFAULT true,
	`created_at` timestamp DEFAULT (now()),
	`updated_at` timestamp DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `packages_id` PRIMARY KEY(`id`)
);

CREATE TABLE `member_packages` (
	`id` int AUTO_INCREMENT NOT NULL,
	`member_id` int NOT NULL,
	`package_id` int NOT NULL,
	`start_date` date NOT NULL,
	`expire_date` date NOT NULL,
	`freeze_days_used` int NOT NULL DEFAULT 0,
	`status` enum('ACTIVE','EXPIRED','FROZEN','CANCELLED') NOT NULL DEFAULT 'ACTIVE',
	`paid_amount` int NOT NULL,
	`created_at` timestamp DEFAULT (now()),
	`updated_at` timestamp DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `member_packages_id` PRIMARY KEY(`id`)
);

CREATE TABLE `card_pool` (
	`id` int AUTO_INCREMENT NOT NULL,
	`serial` varchar(20) NOT NULL,
	`status` enum('AVAILABLE','IN_USE','LOST') NOT NULL DEFAULT 'AVAILABLE',
	`member_id` int,
	`assigned_at` timestamp,
	`created_at` timestamp DEFAULT (now()),
	CONSTRAINT `card_pool_id` PRIMARY KEY(`id`),
	CONSTRAINT `card_pool_serial_unique` UNIQUE(`serial`)
);

CREATE TABLE `access_logs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`member_id` int,
	`serial` varchar(20),
	`result` enum('APPROVED','REJECTED') NOT NULL,
	`reason` varchar(255),
	`scanned_at` timestamp DEFAULT (now()),
	CONSTRAINT `access_logs_id` PRIMARY KEY(`id`)
);

CREATE TABLE `payments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`member_id` int NOT NULL,
	`amount` decimal(10,2) NOT NULL,
	`method` enum('CASH','QR_PROMPTPAY','TRANSFER','CREDIT_CARD') NOT NULL,
	`status` enum('PAID','PENDING','REFUNDED') NOT NULL DEFAULT 'PAID',
	`note` text,
	`receipt_number` varchar(20),
	`created_at` timestamp DEFAULT (now()),
	CONSTRAINT `payments_id` PRIMARY KEY(`id`),
	CONSTRAINT `payments_receipt_number_unique` UNIQUE(`receipt_number`)
);

CREATE TABLE `promotions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(100) NOT NULL,
	`description` text,
	`type` enum('DISCOUNT_AMOUNT','DISCOUNT_PERCENT','BONUS_DAYS') NOT NULL,
	`value` decimal(10,2) NOT NULL,
	`start_date` date NOT NULL,
	`end_date` date NOT NULL,
	`is_active` boolean NOT NULL DEFAULT true,
	`created_at` timestamp DEFAULT (now()),
	CONSTRAINT `promotions_id` PRIMARY KEY(`id`)
);

ALTER TABLE `member_packages` ADD CONSTRAINT `member_packages_member_id_members_id_fk` FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON DELETE no action ON UPDATE no action;
ALTER TABLE `member_packages` ADD CONSTRAINT `member_packages_package_id_packages_id_fk` FOREIGN KEY (`package_id`) REFERENCES `packages`(`id`) ON DELETE no action ON UPDATE no action;
ALTER TABLE `card_pool` ADD CONSTRAINT `card_pool_member_id_members_id_fk` FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON DELETE no action ON UPDATE no action;
ALTER TABLE `access_logs` ADD CONSTRAINT `access_logs_member_id_members_id_fk` FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON DELETE no action ON UPDATE no action;
ALTER TABLE `payments` ADD CONSTRAINT `payments_member_id_members_id_fk` FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON DELETE no action ON UPDATE no action;
