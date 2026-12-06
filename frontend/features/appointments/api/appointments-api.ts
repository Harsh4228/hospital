import { apiRequest, type Page } from "@/shared/lib/api-client";
import type { BookingBody } from "../schemas/appointment-schemas";
import type { Appointment, AppointmentsQuery, DoctorDay, DoctorSlots, QueueBoard, StatusTarget } from "../types";

const unwrap = <T,>(res: { data: T }) => res.data;

export const appointmentsApi = {
  listDoctors: (date: string, departmentId?: string) =>
    apiRequest<{ data: DoctorDay[] }>("/appointments/doctors", { query: { date, departmentId } }).then(unwrap),
  getSlots: (doctorId: string, date: string) => apiRequest<{ data: DoctorSlots }>("/appointments/slots", { query: { doctorId, date } }).then(unwrap),
  list: (query: AppointmentsQuery) => apiRequest<Page<Appointment>>("/appointments", { query: { ...query } }),
  get: (id: string) => apiRequest<{ data: Appointment }>(`/appointments/${id}`).then(unwrap),
  book: (body: BookingBody, idempotencyKey?: string) =>
    apiRequest<{ data: Appointment }>("/appointments", { method: "POST", body, idempotencyKey }).then(unwrap),
  changeStatus: (id: string, body: { status: StatusTarget; reason: string | null; version: number }, idempotencyKey?: string) =>
    apiRequest<{ data: Appointment }>(`/appointments/${id}/status`, { method: "POST", body, idempotencyKey }).then(unwrap),
  reschedule: (id: string, body: { date: string; time: string; doctorId?: string; version: number }, idempotencyKey?: string) =>
    apiRequest<{ data: Appointment }>(`/appointments/${id}/reschedule`, { method: "POST", body, idempotencyKey }).then(unwrap),
  remind: (id: string, idempotencyKey?: string) =>
    apiRequest<{ data: Appointment }>(`/appointments/${id}/remind`, { method: "POST", idempotencyKey }).then(unwrap),
  setVideoLink: (id: string, body: { videoLink: string | null; version: number }) =>
    apiRequest<{ data: Appointment }>(`/appointments/${id}/video-link`, { method: "PUT", body }).then(unwrap),
  callNext: (doctorId: string, idempotencyKey?: string) =>
    apiRequest<{ data: Appointment }>("/appointments/call-next", { method: "POST", body: { doctorId }, idempotencyKey }).then(unwrap),
  queueBoard: (query: { doctorId?: string; departmentId?: string }) =>
    apiRequest<{ data: QueueBoard }>("/appointments/queue-board", { query }).then(unwrap),
};
