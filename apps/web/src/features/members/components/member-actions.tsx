import { Ellipsis, Pencil, Trash2, UserCheck, UserMinus } from 'lucide-react';
import { AlertDialog } from 'radix-ui';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { FormAlert } from '@/features/auth/components/account-layout';

export function MemberActions({
  email,
  isActive,
  disabled,
  canEdit,
  onEdit,
  onToggle,
  onRemove,
}: {
  email: string;
  isActive: boolean;
  disabled: boolean;
  canEdit: boolean;
  onEdit: () => void;
  onToggle: () => void;
  onRemove: () => void;
}) {
  const StatusIcon = isActive ? UserMinus : UserCheck;

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          size="icon-sm"
          variant="outline"
          disabled={disabled}
          aria-label={`Acciones de ${email}`}
        >
          <Ellipsis aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuItem disabled={!canEdit} onSelect={onEdit}>
          <Pencil aria-hidden="true" /> Editar
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onToggle}>
          <StatusIcon aria-hidden="true" /> {isActive ? 'Desactivar' : 'Activar'}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={onRemove}>
          <Trash2 aria-hidden="true" /> Eliminar del equipo
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function RemoveMemberDialog({
  email,
  businessName,
  pending,
  error,
  onCancel,
  onConfirm,
}: {
  email: string;
  businessName: string;
  pending: boolean;
  error: string | undefined;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog.Root open onOpenChange={(open) => !open && !pending && onCancel()}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-50 bg-slate-950/40" />
        <AlertDialog.Content
          className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 space-y-4 rounded-xl border bg-background p-5 shadow-lg sm:p-6"
          aria-busy={pending}
        >
          <AlertDialog.Title className="text-lg font-semibold">
            ¿Eliminar del equipo?
          </AlertDialog.Title>
          <AlertDialog.Description className="text-sm leading-relaxed text-muted-foreground">
            <strong className="break-all text-foreground">{email}</strong> perderá el acceso a{' '}
            <strong className="break-words text-foreground">{businessName}</strong>. Para volver,
            necesitará una nueva invitación.
          </AlertDialog.Description>
          {error && <FormAlert message={error} />}
          <div className="flex flex-wrap justify-end gap-2">
            <AlertDialog.Cancel asChild>
              <Button type="button" variant="outline" disabled={pending}>
                Cancelar
              </Button>
            </AlertDialog.Cancel>
            <Button type="button" variant="destructive" onClick={onConfirm} disabled={pending}>
              {pending ? 'Eliminando…' : 'Eliminar del equipo'}
            </Button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
