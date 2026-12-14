import { useId, useState } from "react";
import { Field, FieldLabel } from "@/client/components/ui/field";
import { Input } from "@/client/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/client/components/ui/select";
import { SuggestionChips } from "@/client/features/projects/contextSuggestions";

/** Picks a saved topic or names a new one. */
export function TopicField({
  topics,
  value,
  onChange,
  suggestions = [],
}: {
  topics: string[];
  value: string;
  onChange: (topic: string) => void;
  /** Names a click fills in for a new topic. */
  suggestions?: string[];
}) {
  const topicId = useId();
  // Kept separately so typing a saved topic's name doesn't hide the input.
  const [creating, setCreating] = useState(!topics.includes(value));
  const items = [
    ...topics.map((name) => ({ value: name, label: name })),
    { value: "", label: "New topic" },
  ];
  return (
    <>
      {topics.length > 0 && (
        <Field>
          <FieldLabel>Topic</FieldLabel>
          <Select
            items={items}
            value={creating ? "" : value}
            onValueChange={(name) => {
              setCreating(!name);
              onChange(name ?? "");
            }}
          >
            <SelectTrigger className="w-full" aria-label="Topic">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {items.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      )}
      {creating && (
        <Field>
          <FieldLabel htmlFor={topicId}>Topic name</FieldLabel>
          <Input
            id={topicId}
            required
            maxLength={100}
            placeholder="e.g. SEO tools"
            value={value}
            onChange={(event) => onChange(event.target.value)}
          />
          <SuggestionChips
            items={suggestions.filter(
              (name) =>
                !topics.some(
                  (topic) => topic.toLowerCase() === name.toLowerCase(),
                ),
            )}
            onPick={onChange}
          />
        </Field>
      )}
    </>
  );
}
