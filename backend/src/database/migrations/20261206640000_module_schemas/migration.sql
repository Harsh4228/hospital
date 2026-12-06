-- Moves every table and enum from public into its module's own Postgres schema (one schema per
-- .prisma file, decision 0024). Table and enum names stay the same; data, indexes, constraints,
-- owned sequences and triggers move with their table. _prisma_migrations and the pg_trgm
-- extension stay in public.
-- Generated from the @@map names in src/database/schema/*.prisma.

CREATE SCHEMA IF NOT EXISTS "accounts";
CREATE SCHEMA IF NOT EXISTS "ai";
CREATE SCHEMA IF NOT EXISTS "ambulance";
CREATE SCHEMA IF NOT EXISTS "appointments";
CREATE SCHEMA IF NOT EXISTS "assets";
CREATE SCHEMA IF NOT EXISTS "audit";
CREATE SCHEMA IF NOT EXISTS "auth";
CREATE SCHEMA IF NOT EXISTS "beds";
CREATE SCHEMA IF NOT EXISTS "billing";
CREATE SCHEMA IF NOT EXISTS "bloodbank";
CREATE SCHEMA IF NOT EXISTS "crm";
CREATE SCHEMA IF NOT EXISTS "cssd";
CREATE SCHEMA IF NOT EXISTS "diet";
CREATE SCHEMA IF NOT EXISTS "emergency";
CREATE SCHEMA IF NOT EXISTS "emr";
CREATE SCHEMA IF NOT EXISTS "frontdesk";
CREATE SCHEMA IF NOT EXISTS "housekeeping";
CREATE SCHEMA IF NOT EXISTS "hr";
CREATE SCHEMA IF NOT EXISTS "icu";
CREATE SCHEMA IF NOT EXISTS "idempotency";
CREATE SCHEMA IF NOT EXISTS "insurance";
CREATE SCHEMA IF NOT EXISTS "inventory";
CREATE SCHEMA IF NOT EXISTS "ipd";
CREATE SCHEMA IF NOT EXISTS "lab";
CREATE SCHEMA IF NOT EXISTS "mortuary";
CREATE SCHEMA IF NOT EXISTS "notifications";
CREATE SCHEMA IF NOT EXISTS "nursing";
CREATE SCHEMA IF NOT EXISTS "opd";
CREATE SCHEMA IF NOT EXISTS "ot";
CREATE SCHEMA IF NOT EXISTS "patients";
CREATE SCHEMA IF NOT EXISTS "pharmacy";
CREATE SCHEMA IF NOT EXISTS "portal";
CREATE SCHEMA IF NOT EXISTS "quality";
CREATE SCHEMA IF NOT EXISTS "radiology";
CREATE SCHEMA IF NOT EXISTS "settings";
CREATE SCHEMA IF NOT EXISTS "specialty";
CREATE SCHEMA IF NOT EXISTS "staff";
CREATE SCHEMA IF NOT EXISTS "sysadmin";

-- accounts
ALTER TYPE "public"."accounts_nature" SET SCHEMA "accounts";
ALTER TYPE "public"."accounts_voucher_type" SET SCHEMA "accounts";
ALTER TYPE "public"."accounts_voucher_status" SET SCHEMA "accounts";
ALTER TYPE "public"."accounts_voucher_source" SET SCHEMA "accounts";
ALTER TABLE "public"."accounts_group" SET SCHEMA "accounts";
ALTER TABLE "public"."accounts_ledger" SET SCHEMA "accounts";
ALTER TABLE "public"."accounts_voucher" SET SCHEMA "accounts";
ALTER TABLE "public"."accounts_voucher_line" SET SCHEMA "accounts";

-- ai
ALTER TYPE "public"."ai_feature" SET SCHEMA "ai";
ALTER TYPE "public"."ai_request_status" SET SCHEMA "ai";
ALTER TABLE "public"."ai_request_log" SET SCHEMA "ai";

-- ambulance
ALTER TYPE "public"."ambulance_vehicle_type" SET SCHEMA "ambulance";
ALTER TYPE "public"."ambulance_vehicle_status" SET SCHEMA "ambulance";
ALTER TYPE "public"."ambulance_crew_role" SET SCHEMA "ambulance";
ALTER TYPE "public"."ambulance_trip_type" SET SCHEMA "ambulance";
ALTER TYPE "public"."ambulance_trip_status" SET SCHEMA "ambulance";
ALTER TABLE "public"."ambulance_vehicle" SET SCHEMA "ambulance";
ALTER TABLE "public"."ambulance_crew" SET SCHEMA "ambulance";
ALTER TABLE "public"."ambulance_trip" SET SCHEMA "ambulance";

-- appointments
ALTER TYPE "public"."appointments_status" SET SCHEMA "appointments";
ALTER TYPE "public"."appointments_kind" SET SCHEMA "appointments";
ALTER TYPE "public"."appointments_channel" SET SCHEMA "appointments";
ALTER TYPE "public"."appointments_mode" SET SCHEMA "appointments";
ALTER TABLE "public"."appointments_appointment" SET SCHEMA "appointments";

-- assets
ALTER TYPE "public"."assets_category" SET SCHEMA "assets";
ALTER TYPE "public"."assets_status" SET SCHEMA "assets";
ALTER TYPE "public"."assets_breakdown_status" SET SCHEMA "assets";
ALTER TYPE "public"."assets_calibration_result" SET SCHEMA "assets";
ALTER TABLE "public"."assets_asset" SET SCHEMA "assets";
ALTER TABLE "public"."assets_pm_schedule" SET SCHEMA "assets";
ALTER TABLE "public"."assets_pm_visit" SET SCHEMA "assets";
ALTER TABLE "public"."assets_breakdown" SET SCHEMA "assets";
ALTER TABLE "public"."assets_calibration" SET SCHEMA "assets";

-- audit
ALTER TABLE "public"."audit_log" SET SCHEMA "audit";

-- auth
ALTER TABLE "public"."auth_permission" SET SCHEMA "auth";
ALTER TABLE "public"."auth_role" SET SCHEMA "auth";
ALTER TABLE "public"."auth_role_permission" SET SCHEMA "auth";
ALTER TABLE "public"."auth_user" SET SCHEMA "auth";
ALTER TABLE "public"."auth_user_role" SET SCHEMA "auth";
ALTER TABLE "public"."auth_refresh_token" SET SCHEMA "auth";

-- beds
ALTER TYPE "public"."beds_bed_type" SET SCHEMA "beds";
ALTER TYPE "public"."beds_bed_status" SET SCHEMA "beds";
ALTER TYPE "public"."beds_ward_gender" SET SCHEMA "beds";
ALTER TABLE "public"."beds_ward" SET SCHEMA "beds";
ALTER TABLE "public"."beds_room" SET SCHEMA "beds";
ALTER TABLE "public"."beds_bed" SET SCHEMA "beds";
ALTER TABLE "public"."beds_tariff" SET SCHEMA "beds";
ALTER TABLE "public"."beds_assignment" SET SCHEMA "beds";

-- billing
ALTER TYPE "public"."billing_bill_status" SET SCHEMA "billing";
ALTER TYPE "public"."billing_bill_source" SET SCHEMA "billing";
ALTER TYPE "public"."billing_payment_kind" SET SCHEMA "billing";
ALTER TYPE "public"."billing_payment_mode" SET SCHEMA "billing";
ALTER TYPE "public"."billing_payer_kind" SET SCHEMA "billing";
ALTER TYPE "public"."billing_payment_link_status" SET SCHEMA "billing";
ALTER TABLE "public"."billing_bill" SET SCHEMA "billing";
ALTER TABLE "public"."billing_bill_item" SET SCHEMA "billing";
ALTER TABLE "public"."billing_payment" SET SCHEMA "billing";
ALTER TABLE "public"."billing_tariff" SET SCHEMA "billing";
ALTER TABLE "public"."billing_tariff_rate" SET SCHEMA "billing";
ALTER TABLE "public"."billing_corporate" SET SCHEMA "billing";
ALTER TABLE "public"."billing_credit_note" SET SCHEMA "billing";
ALTER TABLE "public"."billing_package" SET SCHEMA "billing";
ALTER TABLE "public"."billing_package_service" SET SCHEMA "billing";
ALTER TABLE "public"."billing_payment_link" SET SCHEMA "billing";

-- bloodbank
ALTER TYPE "public"."bloodbank_blood_group" SET SCHEMA "bloodbank";
ALTER TYPE "public"."bloodbank_component" SET SCHEMA "bloodbank";
ALTER TYPE "public"."bloodbank_donation_kind" SET SCHEMA "bloodbank";
ALTER TYPE "public"."bloodbank_screening_status" SET SCHEMA "bloodbank";
ALTER TYPE "public"."bloodbank_unit_status" SET SCHEMA "bloodbank";
ALTER TYPE "public"."bloodbank_request_urgency" SET SCHEMA "bloodbank";
ALTER TYPE "public"."bloodbank_request_status" SET SCHEMA "bloodbank";
ALTER TYPE "public"."bloodbank_crossmatch_result" SET SCHEMA "bloodbank";
ALTER TYPE "public"."bloodbank_reaction_severity" SET SCHEMA "bloodbank";
ALTER TABLE "public"."bloodbank_donor" SET SCHEMA "bloodbank";
ALTER TABLE "public"."bloodbank_donation" SET SCHEMA "bloodbank";
ALTER TABLE "public"."bloodbank_unit" SET SCHEMA "bloodbank";
ALTER TABLE "public"."bloodbank_request" SET SCHEMA "bloodbank";
ALTER TABLE "public"."bloodbank_crossmatch" SET SCHEMA "bloodbank";
ALTER TABLE "public"."bloodbank_reaction" SET SCHEMA "bloodbank";

-- crm
ALTER TYPE "public"."crm_lead_source" SET SCHEMA "crm";
ALTER TYPE "public"."crm_lead_status" SET SCHEMA "crm";
ALTER TYPE "public"."crm_task_status" SET SCHEMA "crm";
ALTER TYPE "public"."crm_campaign_channel" SET SCHEMA "crm";
ALTER TYPE "public"."crm_referral_kind" SET SCHEMA "crm";
ALTER TYPE "public"."crm_complaint_category" SET SCHEMA "crm";
ALTER TYPE "public"."crm_complaint_severity" SET SCHEMA "crm";
ALTER TYPE "public"."crm_complaint_status" SET SCHEMA "crm";
ALTER TABLE "public"."crm_campaign" SET SCHEMA "crm";
ALTER TABLE "public"."crm_referral_source" SET SCHEMA "crm";
ALTER TABLE "public"."crm_lead" SET SCHEMA "crm";
ALTER TABLE "public"."crm_task" SET SCHEMA "crm";
ALTER TABLE "public"."crm_complaint" SET SCHEMA "crm";

-- cssd
ALTER TYPE "public"."cssd_set_status" SET SCHEMA "cssd";
ALTER TYPE "public"."cssd_method" SET SCHEMA "cssd";
ALTER TYPE "public"."cssd_indicator_result" SET SCHEMA "cssd";
ALTER TYPE "public"."cssd_cycle_status" SET SCHEMA "cssd";
ALTER TABLE "public"."cssd_set" SET SCHEMA "cssd";
ALTER TABLE "public"."cssd_cycle" SET SCHEMA "cssd";
ALTER TABLE "public"."cssd_cycle_set" SET SCHEMA "cssd";
ALTER TABLE "public"."cssd_issue" SET SCHEMA "cssd";

-- diet
ALTER TYPE "public"."diet_texture" SET SCHEMA "diet";
ALTER TYPE "public"."diet_meal" SET SCHEMA "diet";
ALTER TYPE "public"."diet_order_status" SET SCHEMA "diet";
ALTER TABLE "public"."diet_type" SET SCHEMA "diet";
ALTER TABLE "public"."diet_order" SET SCHEMA "diet";
ALTER TABLE "public"."diet_serving" SET SCHEMA "diet";

-- emergency
ALTER TYPE "public"."emergency_case_status" SET SCHEMA "emergency";
ALTER TYPE "public"."emergency_mlc_type" SET SCHEMA "emergency";
ALTER TYPE "public"."emergency_intimation_mode" SET SCHEMA "emergency";
ALTER TABLE "public"."emergency_case" SET SCHEMA "emergency";
ALTER TABLE "public"."emergency_note" SET SCHEMA "emergency";
ALTER TABLE "public"."emergency_mlc" SET SCHEMA "emergency";
ALTER TABLE "public"."emergency_police_intimation" SET SCHEMA "emergency";

-- emr
ALTER TYPE "public"."emr_problem_status" SET SCHEMA "emr";
ALTER TABLE "public"."emr_problem" SET SCHEMA "emr";

-- frontdesk
ALTER TYPE "public"."frontdesk_pass_status" SET SCHEMA "frontdesk";
ALTER TYPE "public"."frontdesk_pass_kind" SET SCHEMA "frontdesk";
ALTER TABLE "public"."frontdesk_visitor_pass" SET SCHEMA "frontdesk";

-- housekeeping
ALTER TYPE "public"."housekeeping_cleaning_type" SET SCHEMA "housekeeping";
ALTER TYPE "public"."housekeeping_priority" SET SCHEMA "housekeeping";
ALTER TYPE "public"."housekeeping_status" SET SCHEMA "housekeeping";
ALTER TABLE "public"."housekeeping_request" SET SCHEMA "housekeeping";
ALTER TABLE "public"."housekeeping_checklist_template" SET SCHEMA "housekeeping";

-- hr
ALTER TYPE "public"."hr_attendance_source" SET SCHEMA "hr";
ALTER TYPE "public"."hr_leave_status" SET SCHEMA "hr";
ALTER TYPE "public"."hr_payroll_status" SET SCHEMA "hr";
ALTER TABLE "public"."hr_shift" SET SCHEMA "hr";
ALTER TABLE "public"."hr_roster_entry" SET SCHEMA "hr";
ALTER TABLE "public"."hr_attendance" SET SCHEMA "hr";
ALTER TABLE "public"."hr_leave_type" SET SCHEMA "hr";
ALTER TABLE "public"."hr_leave_application" SET SCHEMA "hr";
ALTER TABLE "public"."hr_credential" SET SCHEMA "hr";
ALTER TABLE "public"."hr_salary_structure" SET SCHEMA "hr";
ALTER TABLE "public"."hr_payroll_run" SET SCHEMA "hr";
ALTER TABLE "public"."hr_payslip" SET SCHEMA "hr";

-- icu
ALTER TABLE "public"."icu_flowsheet_entry" SET SCHEMA "icu";

-- idempotency
ALTER TABLE "public"."common_idempotency_key" SET SCHEMA "idempotency";

-- insurance
ALTER TYPE "public"."insurance_payer_kind" SET SCHEMA "insurance";
ALTER TYPE "public"."insurance_relationship" SET SCHEMA "insurance";
ALTER TYPE "public"."insurance_preauth_status" SET SCHEMA "insurance";
ALTER TYPE "public"."insurance_enhancement_status" SET SCHEMA "insurance";
ALTER TYPE "public"."insurance_claim_status" SET SCHEMA "insurance";
ALTER TABLE "public"."insurance_payer" SET SCHEMA "insurance";
ALTER TABLE "public"."insurance_policy" SET SCHEMA "insurance";
ALTER TABLE "public"."insurance_preauth" SET SCHEMA "insurance";
ALTER TABLE "public"."insurance_enhancement" SET SCHEMA "insurance";
ALTER TABLE "public"."insurance_claim" SET SCHEMA "insurance";
ALTER TABLE "public"."insurance_document" SET SCHEMA "insurance";

-- inventory
ALTER TYPE "public"."inventory_category" SET SCHEMA "inventory";
ALTER TYPE "public"."inventory_indent_status" SET SCHEMA "inventory";
ALTER TYPE "public"."inventory_movement_type" SET SCHEMA "inventory";
ALTER TYPE "public"."inventory_adjustment_kind" SET SCHEMA "inventory";
ALTER TYPE "public"."inventory_adjustment_reason" SET SCHEMA "inventory";
ALTER TYPE "public"."inventory_po_status" SET SCHEMA "inventory";
ALTER TYPE "public"."inventory_return_reason" SET SCHEMA "inventory";
ALTER TABLE "public"."inventory_location" SET SCHEMA "inventory";
ALTER TABLE "public"."inventory_adjustment" SET SCHEMA "inventory";
ALTER TABLE "public"."inventory_item" SET SCHEMA "inventory";
ALTER TABLE "public"."inventory_batch" SET SCHEMA "inventory";
ALTER TABLE "public"."inventory_supplier" SET SCHEMA "inventory";
ALTER TABLE "public"."inventory_purchase" SET SCHEMA "inventory";
ALTER TABLE "public"."inventory_purchase_line" SET SCHEMA "inventory";
ALTER TABLE "public"."inventory_indent" SET SCHEMA "inventory";
ALTER TABLE "public"."inventory_indent_line" SET SCHEMA "inventory";
ALTER TABLE "public"."inventory_movement" SET SCHEMA "inventory";
ALTER TABLE "public"."inventory_purchase_order" SET SCHEMA "inventory";
ALTER TABLE "public"."inventory_purchase_order_line" SET SCHEMA "inventory";
ALTER TABLE "public"."inventory_vendor_return" SET SCHEMA "inventory";
ALTER TABLE "public"."inventory_vendor_return_line" SET SCHEMA "inventory";

-- ipd
ALTER TYPE "public"."ipd_admission_status" SET SCHEMA "ipd";
ALTER TYPE "public"."ipd_note_kind" SET SCHEMA "ipd";
ALTER TYPE "public"."ipd_dose_status" SET SCHEMA "ipd";
ALTER TABLE "public"."ipd_admission" SET SCHEMA "ipd";
ALTER TABLE "public"."ipd_note" SET SCHEMA "ipd";
ALTER TABLE "public"."ipd_medication_order" SET SCHEMA "ipd";
ALTER TABLE "public"."ipd_medication_dose" SET SCHEMA "ipd";
ALTER TABLE "public"."ipd_discharge_summary" SET SCHEMA "ipd";

-- lab
ALTER TYPE "public"."lab_sample_type" SET SCHEMA "lab";
ALTER TYPE "public"."lab_order_status" SET SCHEMA "lab";
ALTER TYPE "public"."lab_order_source" SET SCHEMA "lab";
ALTER TYPE "public"."lab_result_flag" SET SCHEMA "lab";
ALTER TABLE "public"."lab_test" SET SCHEMA "lab";
ALTER TABLE "public"."lab_test_parameter" SET SCHEMA "lab";
ALTER TABLE "public"."lab_test_range" SET SCHEMA "lab";
ALTER TABLE "public"."lab_sample" SET SCHEMA "lab";
ALTER TABLE "public"."lab_order" SET SCHEMA "lab";
ALTER TABLE "public"."lab_order_item" SET SCHEMA "lab";
ALTER TABLE "public"."lab_result" SET SCHEMA "lab";
ALTER TABLE "public"."lab_package" SET SCHEMA "lab";
ALTER TABLE "public"."lab_package_test" SET SCHEMA "lab";

-- mortuary
ALTER TYPE "public"."mortuary_chamber_status" SET SCHEMA "mortuary";
ALTER TYPE "public"."mortuary_case_source" SET SCHEMA "mortuary";
ALTER TYPE "public"."mortuary_case_status" SET SCHEMA "mortuary";
ALTER TABLE "public"."mortuary_chamber" SET SCHEMA "mortuary";
ALTER TABLE "public"."mortuary_case" SET SCHEMA "mortuary";

-- notifications
ALTER TYPE "public"."notifications_channel" SET SCHEMA "notifications";
ALTER TYPE "public"."notifications_outbound_status" SET SCHEMA "notifications";
ALTER TABLE "public"."notifications_notification" SET SCHEMA "notifications";
ALTER TABLE "public"."notifications_outbound_message" SET SCHEMA "notifications";

-- nursing
ALTER TYPE "public"."nursing_shift" SET SCHEMA "nursing";
ALTER TYPE "public"."nursing_io_kind" SET SCHEMA "nursing";
ALTER TYPE "public"."nursing_io_route" SET SCHEMA "nursing";
ALTER TABLE "public"."nursing_handover" SET SCHEMA "nursing";
ALTER TABLE "public"."nursing_io_entry" SET SCHEMA "nursing";

-- opd
ALTER TYPE "public"."opd_visit_status" SET SCHEMA "opd";
ALTER TABLE "public"."opd_visit" SET SCHEMA "opd";
ALTER TABLE "public"."opd_prescription_item" SET SCHEMA "opd";
ALTER TABLE "public"."opd_order" SET SCHEMA "opd";

-- ot
ALTER TYPE "public"."ot_surgery_status" SET SCHEMA "ot";
ALTER TYPE "public"."ot_priority" SET SCHEMA "ot";
ALTER TABLE "public"."ot_theatre" SET SCHEMA "ot";
ALTER TABLE "public"."ot_surgery" SET SCHEMA "ot";
ALTER TABLE "public"."ot_addendum" SET SCHEMA "ot";

-- patients
ALTER TYPE "public"."patients_gender" SET SCHEMA "patients";
ALTER TYPE "public"."patients_blood_group" SET SCHEMA "patients";
ALTER TYPE "public"."patients_id_proof_type" SET SCHEMA "patients";
ALTER TYPE "public"."patients_category" SET SCHEMA "patients";
ALTER TYPE "public"."patients_allergy_kind" SET SCHEMA "patients";
ALTER TYPE "public"."patients_allergy_severity" SET SCHEMA "patients";
ALTER TYPE "public"."patients_history_item_kind" SET SCHEMA "patients";
ALTER TYPE "public"."patients_document_kind" SET SCHEMA "patients";
ALTER TYPE "public"."patients_consent_type" SET SCHEMA "patients";
ALTER TYPE "public"."patients_consent_given_by" SET SCHEMA "patients";
ALTER TYPE "public"."patients_consent_status" SET SCHEMA "patients";
ALTER TABLE "public"."patients_patient" SET SCHEMA "patients";
ALTER TABLE "public"."patients_allergy" SET SCHEMA "patients";
ALTER TABLE "public"."patients_history_item" SET SCHEMA "patients";
ALTER TABLE "public"."patients_vitals" SET SCHEMA "patients";
ALTER TABLE "public"."patients_document" SET SCHEMA "patients";
ALTER TABLE "public"."patients_consent" SET SCHEMA "patients";

-- pharmacy
ALTER TYPE "public"."pharmacy_movement_type" SET SCHEMA "pharmacy";
ALTER TYPE "public"."pharmacy_adjustment_kind" SET SCHEMA "pharmacy";
ALTER TYPE "public"."pharmacy_indent_status" SET SCHEMA "pharmacy";
ALTER TYPE "public"."pharmacy_sale_status" SET SCHEMA "pharmacy";
ALTER TYPE "public"."pharmacy_drug_schedule" SET SCHEMA "pharmacy";
ALTER TYPE "public"."pharmacy_register_entry_type" SET SCHEMA "pharmacy";
ALTER TYPE "public"."pharmacy_supplier_return_status" SET SCHEMA "pharmacy";
ALTER TABLE "public"."pharmacy_medicine" SET SCHEMA "pharmacy";
ALTER TABLE "public"."pharmacy_batch" SET SCHEMA "pharmacy";
ALTER TABLE "public"."pharmacy_purchase" SET SCHEMA "pharmacy";
ALTER TABLE "public"."pharmacy_purchase_line" SET SCHEMA "pharmacy";
ALTER TABLE "public"."pharmacy_sale" SET SCHEMA "pharmacy";
ALTER TABLE "public"."pharmacy_sale_line" SET SCHEMA "pharmacy";
ALTER TABLE "public"."pharmacy_return" SET SCHEMA "pharmacy";
ALTER TABLE "public"."pharmacy_return_line" SET SCHEMA "pharmacy";
ALTER TABLE "public"."pharmacy_indent" SET SCHEMA "pharmacy";
ALTER TABLE "public"."pharmacy_indent_line" SET SCHEMA "pharmacy";
ALTER TABLE "public"."pharmacy_movement" SET SCHEMA "pharmacy";
ALTER TABLE "public"."pharmacy_adjustment" SET SCHEMA "pharmacy";
ALTER TABLE "public"."pharmacy_controlled_register" SET SCHEMA "pharmacy";
ALTER TABLE "public"."pharmacy_supplier_return" SET SCHEMA "pharmacy";
ALTER TABLE "public"."pharmacy_supplier_return_line" SET SCHEMA "pharmacy";

-- portal
ALTER TYPE "public"."portal_family_link_status" SET SCHEMA "portal";
ALTER TYPE "public"."portal_feedback_kind" SET SCHEMA "portal";
ALTER TYPE "public"."portal_feedback_category" SET SCHEMA "portal";
ALTER TABLE "public"."portal_link" SET SCHEMA "portal";
ALTER TABLE "public"."portal_family_link" SET SCHEMA "portal";
ALTER TABLE "public"."portal_feedback" SET SCHEMA "portal";

-- quality
ALTER TYPE "public"."quality_incident_type" SET SCHEMA "quality";
ALTER TYPE "public"."quality_incident_severity" SET SCHEMA "quality";
ALTER TYPE "public"."quality_incident_status" SET SCHEMA "quality";
ALTER TYPE "public"."quality_indicator_direction" SET SCHEMA "quality";
ALTER TYPE "public"."quality_audit_result" SET SCHEMA "quality";
ALTER TABLE "public"."quality_incident" SET SCHEMA "quality";
ALTER TABLE "public"."quality_capa" SET SCHEMA "quality";
ALTER TABLE "public"."quality_indicator" SET SCHEMA "quality";
ALTER TABLE "public"."quality_indicator_value" SET SCHEMA "quality";
ALTER TABLE "public"."quality_checklist" SET SCHEMA "quality";
ALTER TABLE "public"."quality_checklist_item" SET SCHEMA "quality";
ALTER TABLE "public"."quality_audit" SET SCHEMA "quality";
ALTER TABLE "public"."quality_audit_response" SET SCHEMA "quality";

-- radiology
ALTER TYPE "public"."radiology_modality" SET SCHEMA "radiology";
ALTER TYPE "public"."radiology_order_status" SET SCHEMA "radiology";
ALTER TYPE "public"."radiology_order_source" SET SCHEMA "radiology";
ALTER TYPE "public"."radiology_priority" SET SCHEMA "radiology";
ALTER TYPE "public"."radiology_report_status" SET SCHEMA "radiology";
ALTER TABLE "public"."radiology_order" SET SCHEMA "radiology";
ALTER TABLE "public"."radiology_report" SET SCHEMA "radiology";
ALTER TABLE "public"."radiology_addendum" SET SCHEMA "radiology";

-- settings
ALTER TYPE "public"."settings_department_kind" SET SCHEMA "settings";
ALTER TYPE "public"."settings_service_category" SET SCHEMA "settings";
ALTER TYPE "public"."settings_id_reset_rule" SET SCHEMA "settings";
ALTER TABLE "public"."settings_hospital" SET SCHEMA "settings";
ALTER TABLE "public"."settings_branch" SET SCHEMA "settings";
ALTER TABLE "public"."settings_department" SET SCHEMA "settings";
ALTER TABLE "public"."settings_tax" SET SCHEMA "settings";
ALTER TABLE "public"."settings_service" SET SCHEMA "settings";
ALTER TABLE "public"."settings_id_sequence" SET SCHEMA "settings";

-- specialty
ALTER TYPE "public"."specialty_pregnancy_status" SET SCHEMA "specialty";
ALTER TYPE "public"."specialty_dialysis_access" SET SCHEMA "specialty";
ALTER TYPE "public"."specialty_physio_plan_status" SET SCHEMA "specialty";
ALTER TABLE "public"."specialty_pregnancy" SET SCHEMA "specialty";
ALTER TABLE "public"."specialty_anc_visit" SET SCHEMA "specialty";
ALTER TABLE "public"."specialty_dialysis_session" SET SCHEMA "specialty";
ALTER TABLE "public"."specialty_physio_plan" SET SCHEMA "specialty";
ALTER TABLE "public"."specialty_physio_session" SET SCHEMA "specialty";

-- staff
ALTER TYPE "public"."staff_type" SET SCHEMA "staff";
ALTER TYPE "public"."staff_visit_type" SET SCHEMA "staff";
ALTER TABLE "public"."staff_member" SET SCHEMA "staff";
ALTER TABLE "public"."staff_consultation_fee" SET SCHEMA "staff";
ALTER TABLE "public"."staff_schedule" SET SCHEMA "staff";
ALTER TABLE "public"."staff_leave" SET SCHEMA "staff";

-- sysadmin
ALTER TYPE "public"."sysadmin_announcement_kind" SET SCHEMA "sysadmin";
ALTER TYPE "public"."sysadmin_announcement_severity" SET SCHEMA "sysadmin";
ALTER TYPE "public"."sysadmin_backup_type" SET SCHEMA "sysadmin";
ALTER TYPE "public"."sysadmin_backup_status" SET SCHEMA "sysadmin";
ALTER TABLE "public"."sysadmin_announcement" SET SCHEMA "sysadmin";
ALTER TABLE "public"."sysadmin_backup_run" SET SCHEMA "sysadmin";

-- The audit log's append-only trigger functions belong with it.
ALTER FUNCTION "public"."audit_log_immutable"() SET SCHEMA "audit";
ALTER FUNCTION "public"."audit_log_append_only"() SET SCHEMA "audit";
