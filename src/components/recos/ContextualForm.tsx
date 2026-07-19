import { useState } from "react";

interface ContextualFormProps {
  disabled: boolean;
  busy: boolean;
  onSubmit: (context: string) => Promise<boolean>;
}

/** Champ d'envie du moment : génère un lot contextuel de 3 titres vérifiés (SPEC §8.6). */
export function ContextualForm({ disabled, busy, onSubmit }: ContextualFormProps) {
  const [value, setValue] = useState("");

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!value.trim() || disabled || busy) return;
        void onSubmit(value.trim()).then((ok) => {
          if (ok) setValue("");
        });
      }}
    >
      <label htmlFor="contextual-input" className="overline">
        Une envie précise ?
      </label>
      <div className="flex gap-2 flex-wrap">
        <input
          id="contextual-input"
          className="field flex-1 min-w-52"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="un truc court et drôle, un pavé russe…"
        />
        <button type="submit" className="btn" disabled={disabled || busy || !value.trim()}>
          Proposer
        </button>
      </div>
    </form>
  );
}
