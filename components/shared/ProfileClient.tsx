'use client';

import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2, Check } from 'lucide-react';
import { toast } from 'sonner';
import { updateProfileAction } from '@/app/(app)/profile/actions';
import { updateProfileSchema } from '@/lib/api/schemas';
import { findTeam, type F1TeamSlug } from '@/lib/f1/teams';
import type { Profile } from '@/lib/types';
import { initialsOf } from '@/lib/utils';
import { RacingAvatar } from '@/components/f1/RacingAvatar';
import { RacingNumberPicker } from '@/components/f1/RacingNumberPicker';
import { TeamPicker } from '@/components/f1/TeamPicker';
import { applyTeamAttribute, persistTeam, readStoredTeam } from '@/components/f1/teamTheme';
import type { z } from 'zod';

// Mismo esquema que valida el servidor.
const schema = updateProfileSchema;

type FormData = z.infer<typeof schema>;

interface Props {
  profile: Profile | null;
  email: string;
}

export function ProfileClient({ profile, email }: Props) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { full_name: profile?.full_name ?? '' },
  });

  // Número y equipo viven fuera del formulario: son selectores propios, no
  // campos de texto. Lo guardado se recuerda para saber si hay cambios y para
  // deshacer la vista previa.
  const [saved, setSaved] = useState({
    racing_number: profile?.racing_number ?? null,
    favorite_team: profile?.favorite_team ?? null,
  });
  const [racingNumber, setRacingNumber] = useState<number | null>(saved.racing_number);
  const [team, setTeam] = useState<F1TeamSlug | null>(saved.favorite_team);
  // Copia del nombre solo para la vista previa del avatar.
  const [name, setName] = useState(profile?.full_name ?? '');

  // Vista previa en vivo: el acento del equipo elegido se aplica a toda la
  // página antes de guardar. Si se sale sin guardar, vuelve el guardado (el
  // que TeamThemeSync y onSubmit dejan en localStorage).
  useEffect(() => {
    applyTeamAttribute(team);
  }, [team]);
  useEffect(() => () => applyTeamAttribute(readStoredTeam()), []);

  const f1Dirty = racingNumber !== saved.racing_number || team !== saved.favorite_team;

  async function onSubmit(data: FormData) {
    const result = await updateProfileAction({
      full_name: data.full_name,
      racing_number: racingNumber,
      favorite_team: team,
    });
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    // Reinicia el estado del formulario para que "Guardar" vuelva a quedar
    // deshabilitado hasta el siguiente cambio.
    reset({ full_name: result.data.full_name });
    setSaved({ racing_number: result.data.racing_number, favorite_team: result.data.favorite_team });
    // Se guarda ya para la próxima carga: el script inicial lo aplica antes
    // del primer render y no hay parpadeo al refrescar.
    persistTeam(result.data.favorite_team);
    toast.success('Perfil actualizado');
  }

  const selectedTeam = findTeam(team);
  const nameField = register('full_name');

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      className="bg-[var(--color-surface)] rounded-2xl p-6 shadow-[var(--shadow-card)] space-y-8"
    >
      {/* Vista previa del avatar y del acento */}
      <div className="flex items-center gap-4 pb-6 border-b border-[var(--color-gray-border)]">
        <RacingAvatar racingNumber={racingNumber} team={team} initials={initialsOf(name, email)} size="lg" />
        <div className="min-w-0">
          <p className="font-display font-bold text-lg text-[var(--color-text)] truncate">
            {name.trim() || 'Sin nombre'}
          </p>
          <p className="text-sm text-[var(--color-text-soft)] truncate">{email}</p>
          <p className="mt-1 text-meta">
            {racingNumber ? `N.º ${racingNumber}` : 'Sin número'} · {selectedTeam ? selectedTeam.name : 'Sin equipo'}
            {f1Dirty && ' · vista previa sin guardar'}
          </p>
        </div>
      </div>

      <section className="space-y-4">
        <div>
          <label htmlFor="profile-name" className="block text-sm font-medium text-[var(--color-text)] mb-1.5">
            Nombre completo
          </label>
          <input
            id="profile-name"
            type="text"
            className="w-full px-4 py-2.5 rounded-lg border border-[var(--color-gray-border)] bg-[var(--color-surface)] text-[var(--color-text)] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] transition-all"
            {...nameField}
            onChange={(e) => {
              setName(e.target.value);
              void nameField.onChange(e);
            }}
          />
          {errors.full_name && (
            <p className="mt-1 text-xs text-red-500 dark:text-red-400">{errors.full_name.message}</p>
          )}
        </div>

        <div>
          <label htmlFor="profile-email" className="block text-sm font-medium text-[var(--color-text)] mb-1.5">
            Correo electrónico
          </label>
          <input
            id="profile-email"
            type="email"
            value={email}
            disabled
            className="w-full px-4 py-2.5 rounded-lg border border-[var(--color-gray-border)] text-[var(--color-gray-mid)] bg-[var(--color-gray-light)] cursor-not-allowed"
          />
          <p className="mt-1 text-xs text-[var(--color-gray-mid)]">El correo no se puede cambiar desde aquí.</p>
        </div>
      </section>

      <section className="space-y-3">
        <div>
          <h2 id="profile-number-label" className="heading-section text-[var(--color-text)]">
            Número de piloto
          </h2>
          <p className="text-meta">Se muestra en tu avatar. Usa las flechas para moverte por la cuadrícula.</p>
        </div>
        <RacingNumberPicker value={racingNumber} onChange={setRacingNumber} labelledBy="profile-number-label" />
      </section>

      <section className="space-y-3">
        <div>
          <h2 id="profile-team-label" className="heading-section text-[var(--color-text)]">
            Equipo favorito
          </h2>
          <p className="text-meta">Su color pasa a ser el acento de toda la aplicación.</p>
        </div>
        <TeamPicker value={team} onChange={setTeam} labelledBy="profile-team-label" />
      </section>

      <div className="flex flex-wrap items-center gap-3 pt-2">
        <button
          type="submit"
          disabled={isSubmitting || (!isDirty && !f1Dirty)}
          className="flex items-center gap-2 px-5 py-2.5 bg-[var(--color-primary)] text-[var(--color-on-primary)] font-display font-semibold rounded-lg hover:bg-[var(--color-primary-dark)] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {isSubmitting ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
          Guardar cambios
        </button>
        {f1Dirty && (
          <button
            type="button"
            onClick={() => {
              setRacingNumber(saved.racing_number);
              setTeam(saved.favorite_team);
            }}
            className="px-4 py-2.5 text-sm font-medium text-[var(--color-text-soft)] rounded-lg hover:bg-[var(--color-gray-light)] transition-colors"
          >
            Descartar
          </button>
        )}
      </div>
    </form>
  );
}
