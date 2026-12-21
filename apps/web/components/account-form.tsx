'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import { send } from '@/lib/client';
import type { Profile } from '@/lib/types';

const DIETS = [
  ['veg', 'Vegetarian'],
  ['eggetarian', 'Vegetarian + egg'],
  ['jain', 'Jain'],
  ['nonveg', 'Non-vegetarian'],
];
const ALLERGENS = [
  ['peanut', 'Peanut'],
  ['tree_nut', 'Tree nuts'],
  ['dairy', 'Dairy'],
  ['gluten', 'Gluten'],
  ['soy', 'Soy'],
  ['egg', 'Egg'],
  ['shellfish', 'Shellfish'],
];
const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];

/** The address of a user who gave none. It must not stay behind when the city changes. */
const cityCentre = (city: string | undefined) => `${city} city centre`;

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="font-semibold">{label}</span>
      {hint && <span className="block text-sm text-quiet">{hint}</span>}
      <span className="mt-1.5 block">{children}</span>
    </label>
  );
}

function Choice({ type, name, value, label, checked }: ChoiceProps) {
  return (
    <label className="cursor-pointer rounded-full border border-line bg-white px-4 py-2 select-none has-checked:border-leaf has-checked:bg-leaf-soft has-checked:font-semibold has-checked:text-leaf-dark has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-leaf">
      <input
        type={type}
        name={name}
        value={value}
        defaultChecked={checked}
        required={type === 'radio'}
        className="sr-only"
      />
      {label}
    </label>
  );
}
interface ChoiceProps {
  type: 'radio' | 'checkbox';
  name: string;
  value: string;
  label: string;
  checked: boolean;
}

/** What the API expects, from the fields of the form. */
function readForm(form: HTMLFormElement, isSignup: boolean) {
  const data = new FormData(form);
  const text = (name: string) => String(data.get(name) ?? '').trim();
  return {
    ...(isSignup ? { email: text('email'), password: String(data.get('password')) } : {}),
    name: text('name'),
    diet: text('diet'),
    allergens: [
      ...data.getAll('allergen').map(String),
      ...text('other')
        .split(',')
        .map((name) => name.trim()),
    ].filter(Boolean),
    default_budget: text('budget') === '' ? null : Number(text('budget')),
    city: text('city'),
    address_text: text('address') || cityCentre(text('city')),
  };
}

/** Signs a new user up, or changes the profile of an existing one. */
export function AccountForm({ profile }: { profile?: Profile }) {
  const [state, setState] = useState<'ready' | 'busy' | 'saved'>('ready');
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = readForm(event.currentTarget, !profile);
    setState('busy');
    setError('');
    try {
      if (profile) {
        await send('PATCH', '/api/me', body);
        setState('saved');
      } else {
        await send('POST', '/api/auth/signup', body);
        window.location.assign('/chat');
      }
    } catch (cause) {
      setError((cause as Error).message);
      setState('ready');
    }
  }

  return (
    <form onSubmit={submit} onChange={() => setState('ready')} className="space-y-6">
      <Field label="Name">
        <input
          name="name"
          className="field"
          defaultValue={profile?.name}
          required
          maxLength={100}
        />
      </Field>
      {!profile && (
        <>
          <Field label="Email">
            <input name="email" type="email" autoComplete="email" className="field" required />
          </Field>
          <Field label="Password" hint="At least 8 characters">
            <input
              name="password"
              type="password"
              autoComplete="new-password"
              className="field"
              minLength={8}
              maxLength={128}
              required
            />
          </Field>
        </>
      )}
      <fieldset>
        <legend className="font-semibold">Diet</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {DIETS.map(([value = '', label = '']) => (
            <Choice
              key={value}
              type="radio"
              name="diet"
              {...{ value, label }}
              checked={(profile?.diet ?? 'veg') === value}
            />
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="font-semibold">Allergies</legend>
        <p className="text-sm text-quiet">Genie never puts a dish with these in your cart.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {ALLERGENS.map(([value = '', label = '']) => (
            <Choice
              key={value}
              type="checkbox"
              name="allergen"
              {...{ value, label }}
              checked={profile?.allergens.includes(value) ?? false}
            />
          ))}
        </div>
      </fieldset>
      <Field
        label="Other allergies"
        hint="Separate them with commas. Our menus do not list these, so Genie warns you each time."
      >
        <input
          name="other"
          className="field"
          defaultValue={profile?.untracked_allergens.join(', ')}
          placeholder="mustard, sesame"
        />
      </Field>
      <Field
        label="Usual budget for an order, in ₹"
        hint="With delivery and tax. Leave it empty for none."
      >
        <input
          name="budget"
          type="number"
          inputMode="numeric"
          min={1}
          max={1000000}
          step={1}
          className="field"
          defaultValue={profile?.default_budget ?? ''}
        />
      </Field>
      <div className="grid gap-6 sm:grid-cols-[1fr_2fr]">
        <Field label="City">
          <select name="city" className="field" defaultValue={profile?.city ?? 'Bengaluru'}>
            {CITIES.map((city) => (
              <option key={city}>{city}</option>
            ))}
          </select>
        </Field>
        <Field label="Delivery address">
          <input
            name="address"
            className="field"
            defaultValue={
              profile?.address_text === cityCentre(profile?.city) ? '' : profile?.address_text
            }
            placeholder="12 MG Road"
            maxLength={300}
            autoComplete="street-address"
          />
        </Field>
      </div>
      <p className="text-sm text-quiet">
        Delivery times are measured from the centre of your city.
      </p>
      {error && (
        <p role="alert" className="rounded-xl bg-chilli-soft px-4 py-3 text-chilli">
          {error}
        </p>
      )}
      <div className="flex items-center gap-4">
        <button className="button-primary" disabled={state === 'busy'}>
          {profile ? 'Save changes' : 'Create account'}
        </button>
        <span role="status" className="text-leaf">
          {state === 'saved' && 'Saved. Genie uses this from your next message.'}
        </span>
      </div>
    </form>
  );
}
