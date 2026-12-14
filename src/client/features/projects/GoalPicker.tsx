import { useState } from "react";
import { Button } from "@/client/components/ui/button";
import { Textarea } from "@/client/components/ui/textarea";

const OTHER_GOAL = "Something else";
const GOALS = [
  "Get more leads or sales",
  "Rank for specific keywords",
  "Show up in AI answers",
  "Grow in my local area",
];

/** The saved goal text: each chosen goal, then the user's own words, one per line. */
function goalText(selected: string[], other: string) {
  return [...selected, other.trim()].filter(Boolean).join("\n");
}

/**
 * Pick any number of goals, plus "Something else" in the user's own words.
 * Reports the goal text through onChange, and as a hidden form field when
 * given a name.
 */
export function GoalPicker({
  labelId,
  initial = "",
  name,
  onChange,
}: {
  labelId: string;
  initial?: string;
  name?: string;
  onChange?: (text: string) => void;
}) {
  const lines = initial
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const [selected, setSelected] = useState(() =>
    lines.filter((line) => GOALS.includes(line)),
  );
  const [other, setOther] = useState(() =>
    lines.filter((line) => !GOALS.includes(line)).join("\n"),
  );
  const [otherOpen, setOtherOpen] = useState(other !== "");
  const update = (nextSelected: string[], nextOther: string) => {
    setSelected(nextSelected);
    setOther(nextOther);
    onChange?.(goalText(nextSelected, nextOther));
  };
  return (
    <div className="space-y-2">
      <div
        role="group"
        aria-labelledby={labelId}
        className="flex flex-wrap gap-2"
      >
        {GOALS.map((goal) => {
          const on = selected.includes(goal);
          return (
            <Button
              key={goal}
              type="button"
              aria-pressed={on}
              variant={on ? "default" : "outline"}
              size="sm"
              onClick={() =>
                update(
                  on
                    ? selected.filter((item) => item !== goal)
                    : GOALS.filter(
                        (item) => item === goal || selected.includes(item),
                      ),
                  other,
                )
              }
            >
              {goal}
            </Button>
          );
        })}
        <Button
          type="button"
          aria-pressed={otherOpen}
          variant={otherOpen ? "default" : "outline"}
          size="sm"
          onClick={() => {
            if (otherOpen) update(selected, "");
            setOtherOpen(!otherOpen);
          }}
        >
          {OTHER_GOAL}
        </Button>
      </div>
      {otherOpen && (
        <Textarea
          aria-label="Your goal, in your own words"
          value={other}
          onChange={(event) => update(selected, event.target.value)}
          rows={2}
          maxLength={2000}
          autoFocus
        />
      )}
      {name && (
        <input type="hidden" name={name} value={goalText(selected, other)} />
      )}
    </div>
  );
}
