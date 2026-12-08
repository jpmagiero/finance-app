ALTER TABLE `accounts` ADD `owner_user_id` text REFERENCES users(id) ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE `transactions` ADD `expense_share_group_id` text;--> statement-breakpoint
ALTER TABLE `transactions` ADD `expense_share_currency` text;--> statement-breakpoint
CREATE INDEX `transactions_expense_share_group_idx` ON `transactions` (`household_id`,`expense_share_group_id`);
--> statement-breakpoint
UPDATE `accounts`
SET `owner_user_id` = (
  SELECT `household_people`.`user_id`
  FROM `household_people`
  WHERE `household_people`.`id` = `accounts`.`person_id`
    AND `household_people`.`household_id` = `accounts`.`household_id`
)
WHERE `is_shared` = 0 AND `person_id` IS NOT NULL;
