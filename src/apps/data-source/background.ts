import type { CharacterAvatar, CharacterTextField } from "./character-overrides.ts";

export interface CharacterProfileField {
  readonly key: string;
  readonly label: string;
  readonly value: string | null;
}

export interface CharacterProfile {
  readonly id: string;
  readonly name: string;
  readonly profileText: string;
  readonly fields?: readonly CharacterProfileField[];
  readonly overriddenFields?: readonly CharacterTextField[];
  readonly avatar?: CharacterAvatar;
  readonly aliases?: readonly string[];
  readonly role?: string | null;
  readonly personality?: string | null;
  readonly appearance?: string | null;
  readonly background?: string | null;
  readonly currentStatus?: string | null;
}
