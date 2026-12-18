import type { UserRole } from '@/core/domain';

export interface User {
  readonly id: string;
  readonly fullName: string;
  readonly email: string;
  readonly username: string;
  readonly role: UserRole;
  readonly status: 'ACTIVE' | 'DISABLED';
  readonly country: string;
  readonly city: string | null;
}

export interface AuthSession {
  readonly sessionId: string;
  readonly expiresAt: Date;
  readonly user: User;
}

export interface Credentials {
  readonly username: string;
  readonly password: string;
}

export interface Registration {
  readonly fullName: string;
  readonly email: string;
  readonly username: string;
  readonly password: string;
}

export function initials(fullName: string): string {
  return fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join('');
}

export function homePathFor(role: UserRole): string {
  return role === 'ADMIN' ? '/admin' : '/app';
}
