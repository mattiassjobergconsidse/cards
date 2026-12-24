/** The player's name, asked before hosting or joining (remembered on the device). */
import { MAX_NAME_LENGTH, sameName } from "@cards/protocol";
import { type FormEvent, type ReactNode, useId, useState } from "react";
import { useT } from "../i18n";
import type { Profile } from "../session/identity";
import { Button, inputClass, labelClass } from "./ui";

export function PlayerForm({
  initial,
  submitLabel,
  busy = false,
  takenNames = [],
  onSubmit,
}: {
  initial: Profile;
  submitLabel: string;
  busy?: boolean;
  /** Names other players already have (names are unique in a room). */
  takenNames?: readonly string[];
  onSubmit: (profile: Profile) => void;
}): ReactNode {
  const { t } = useT();
  const [name, setName] = useState(initial.name);
  const nameId = useId();
  const nameTaken = takenNames.some((n) => sameName(n, name));
  const valid = name.trim().length > 0 && !nameTaken;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (valid && !busy) onSubmit({ name: name.trim() });
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <label htmlFor={nameId} className={labelClass}>
          {t("join.name")}
        </label>
        <input
          id={nameId}
          className={inputClass}
          value={name}
          maxLength={MAX_NAME_LENGTH}
          autoComplete="nickname"
          placeholder={t("join.namePlaceholder")}
          onChange={(e) => setName(e.target.value)}
          aria-invalid={nameTaken || undefined}
          aria-describedby={nameTaken ? `${nameId}-taken` : undefined}
        />
        {nameTaken ? (
          <p id={`${nameId}-taken`} className="m-0 font-ui text-base font-bold text-brass-300">
            {t("join.nameTaken")}
          </p>
        ) : null}
      </div>
      <Button type="submit" disabled={!valid || busy}>
        {submitLabel}
      </Button>
    </form>
  );
}
