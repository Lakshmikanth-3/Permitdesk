export const roles = [
  "REQUESTER",
  "AREA_OWNER",
  "SAFETY_OFFICER",
  "ADMIN",
] as const;
export type Role = (typeof roles)[number];
export const statuses = [
  "DRAFT",
  "PENDING_APPROVAL",
  "APPROVED",
  "ACTIVE",
  "SUSPENDED",
  "REJECTED",
  "EXPIRED",
  "CLOSED",
  "CLOSED_VERIFIED",
  "CANCELLED",
] as const;
export type Status = (typeof statuses)[number];
export const permitTypes = [
  "HOT_WORK",
  "CONFINED_SPACE",
  "WORKING_AT_HEIGHT",
  "ELECTRICAL_LOTO",
  "EXCAVATION",
] as const;
export type PermitType = (typeof permitTypes)[number];
export type ApprovalRole = "AREA_OWNER" | "SAFETY_OFFICER";
export interface Actor {
  id: string;
  name: string;
  email: string;
  role: Role;
  areaIds: string[];
  active: boolean;
}
export interface PermitContent {
  type: PermitType;
  equipmentId: string | null;
  title: string;
  team: string;
  description: string;
  exactLocation: string;
  plannedStart: string | null;
  plannedEnd: string | null;
  hazards: string[];
  ppe: string[];
  precautions: string[];
  additionalPrecautions: string;
  workOrderRef: string;
  referenceUrl: string;
  typeData: Record<string, string | number | boolean>;
}
export interface Permit extends PermitContent {
  id: string;
  number: string;
  status: Status;
  requesterId: string;
  areaId: string | null;
  revision: number;
  contentRevision: number;
  originalEnd: string | null;
  extendedHours: number;
  completionNotes: string | null;
  verificationNotes: string | null;
  createdAt: string;
  updatedAt: string;
  requesterName?: string;
  equipmentName?: string;
  equipmentTag?: string;
  areaName?: string;
  plantName?: string;
}
export interface Approval {
  id: string;
  permitId: string;
  contentRevision: number;
  role: ApprovalRole;
  actorId: string;
  actorName?: string;
  decision: "APPROVED" | "REJECTED";
  comment: string;
  signature: string | null;
  createdAt: string;
}
export interface AuditEvent {
  id: string;
  permitId: string;
  actorId: string | null;
  actorName: string;
  action: string;
  fromValue: unknown;
  toValue: unknown;
  comment: string;
  createdAt: string;
}
export interface Extension {
  id: string;
  permitId: string;
  requesterId: string;
  hours: number;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  decisionBy: string | null;
  decisionComment: string | null;
  createdAt: string;
}
export interface GasTest {
  id: string;
  permitId: string;
  actorId: string;
  actorName?: string;
  testTime: string;
  data: Record<string, string | number>;
  comment: string;
  createdAt: string;
}
export class DomainError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 409,
  ) {
    super(message);
    this.name = "DomainError";
  }
}
export function ensure(
  condition: unknown,
  code: string,
  message: string,
  status = 409,
): asserts condition {
  if (!condition) throw new DomainError(code, message, status);
}
export const terminalStatuses: Status[] = [
  "REJECTED",
  "EXPIRED",
  "CANCELLED",
  "CLOSED_VERIFIED",
];
export const timedStatuses: Status[] = [
  "PENDING_APPROVAL",
  "APPROVED",
  "ACTIVE",
  "SUSPENDED",
];
