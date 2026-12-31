import { useState } from "react";
import { useContent, UserSettings } from "@/entities/record";
import { useStoredForm } from "@/shared/lib";

/**
 * Shared form state for the tabs that edit the profile settings (Profile,
 * Skills): each tab holds its own draft of the whole settings object and
 * saves it wholesale, so a save from either tab never loses the other's
 * persisted fields.
 */
export function useSettingsForm() {
  const { settings, updateSettings } = useContent();
  const [formData, setFormData] = useStoredForm<UserSettings>(() => settings);
  const [saved, setSaved] = useState(false);

  const handleChange = (field: keyof UserSettings, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleSave = () => {
    updateSettings(formData);
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  return { formData, handleChange, handleSave, saved };
}
