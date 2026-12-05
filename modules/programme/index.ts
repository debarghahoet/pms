// Public interface of the programme module (08 §2.1). Other code imports only this file.
export {
  BOOTSTRAP_COMPANY_SETTINGS_EFFECTIVE_FROM,
  BOOTSTRAP_COMPANY_SETTINGS_ID,
  bootstrapCompanySettingsRow,
  type CompanySettingsCache,
  type CompanySettingsLoader,
  type CompanySettingsRepository,
  createCompanySettingsLoader,
  memoryCompanySettingsRepository,
} from './companySettings.ts';
export { approvedCompanySettingsRead, d1CompanySettingsRepository } from './dal/companySettings.ts';
export {
  COMPANY_SETTINGS_SCHEMA_VERSIONS,
  type CompanySettingsFault,
  type CompanySettingsRow,
  type CompanySettingsState,
  type CompanySettingsVersion,
  readCompanySettingsRow,
  versionInForce,
} from './engine/companySettings.ts';
