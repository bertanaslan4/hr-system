import { apiRequest } from './api';

export type EducationLevel =
  | 'primary'
  | 'middle_school'
  | 'high_school'
  | 'associate'
  | 'bachelor'
  | 'master'
  | 'doctorate';

export const educationLabels: Record<EducationLevel, string> = {
  primary: 'İlkokul',
  middle_school: 'Ortaokul',
  high_school: 'Lise',
  associate: 'Ön lisans',
  bachelor: 'Lisans',
  master: 'Yüksek lisans',
  doctorate: 'Doktora',
};

export type EmergencyContact = { id?: string; fullName: string; relation: string; phone: string };

export type EmployeeDetails = {
  birthDate: string | null;
  educationLevel: EducationLevel | null;
  educationSchool: string | null;
  personalPhone: string | null;
  city: string | null;
  district: string | null;
  address: string | null;
  emergencyContacts: EmergencyContact[];
};

export function getEmployeeDetails(token: string, employeeId: string): Promise<EmployeeDetails> {
  return apiRequest<EmployeeDetails>(`/employees/${employeeId}/details`, { token });
}

export function saveEmployeeDetails(
  token: string,
  employeeId: string,
  body: Omit<EmployeeDetails, 'emergencyContacts'> & { emergencyContacts: Omit<EmergencyContact, 'id'>[] },
): Promise<EmployeeDetails> {
  return apiRequest<EmployeeDetails>(`/employees/${employeeId}/details`, { token, method: 'PUT', body });
}
