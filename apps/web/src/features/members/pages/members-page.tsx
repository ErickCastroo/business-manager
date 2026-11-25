import type { BusinessMembership, MemberData } from '@business-manager/contracts';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { UserPlus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useOutletContext } from 'react-router';

import { PageHeader } from '@/components/page-header';
import { PermissionGuard } from '@/components/permission-guard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { ErrorState } from '@/components/ui/error-state';
import { useSession } from '@/features/auth/session-context';
import {
  listMembers,
  listRoles,
  removeMembership,
  updateMembership,
} from '@/features/members/api/members';
import { MemberActions, RemoveMemberDialog } from '@/features/members/components/member-actions';
import { MemberEditor } from '@/features/members/components/member-editor';
import { RolesAndPermissions } from '@/features/members/components/roles-and-permissions';
import type { ActiveTenant } from '@/features/tenancy/use-active-tenant';
import { ApiError, apiErrorMessage, apiErrorRequestId } from '@/lib/api';

const emptyMembers: MemberData[] = [];
const memberId = (member: MemberData) => member.id;
type Editor = { mode: 'invite' } | { mode: 'edit'; member: MemberData };
type AccessChange =
  { type: 'toggle'; memberId: string; isActive: boolean } | { type: 'remove'; memberId: string };

export function MembersPage() {
  const tenant = useOutletContext<ActiveTenant>();
  const { profile } = useSession();
  if (!tenant.membership || !profile) return null;
  return (
    <MemberDirectory
      key={`${profile.user.id}:${tenant.membership.business.id}`}
      userId={profile.user.id}
      membership={tenant.membership}
      tenant={tenant}
    />
  );
}

function MemberDirectory({
  userId,
  membership,
  tenant,
}: {
  userId: string;
  membership: BusinessMembership;
  tenant: ActiveTenant;
}) {
  const { client } = useSession();
  const cache = useQueryClient();
  const { business, role } = membership;
  const [editor, setEditor] = useState<Editor>();
  const [removal, setRemoval] = useState<MemberData>();
  const [notice, setNotice] = useState('');
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 25 });

  const prefix = ['tenant', userId, business.id] as const;
  const membersKey = [...prefix, 'members'] as const;
  const roles = useQuery({
    queryKey: [...prefix, 'roles'],
    queryFn: ({ signal }) => listRoles(client, business.id, signal),
    retry: false,
  });
  const members = useQuery({
    queryKey: [...membersKey, pagination.pageIndex, pagination.pageSize],
    queryFn: ({ signal }) =>
      listMembers(client, business.id, pagination.pageIndex + 1, pagination.pageSize, signal),
    enabled: roles.isSuccess,
    placeholderData: keepPreviousData,
    retry: false,
  });
  const canManage =
    roles.isSuccess &&
    membership.isOwner &&
    roles.data.data.some(
      (item) => item.id === role.id && item.permissionCodes.includes('users.manage'),
    );
  const editorReady = canManage && !tenant.branchesLoading && !tenant.branchError;
  const {
    mutate: changeAccess,
    reset: resetAccessChange,
    isPending: changingAccess,
    error: accessError,
  } = useMutation({
    mutationFn: async (action: AccessChange) => {
      if (action.type === 'remove') {
        await removeMembership(client, business.id, action.memberId);
      } else {
        await updateMembership(client, business.id, action.memberId, {
          isActive: action.isActive,
        });
      }
    },
    onSuccess: async (_result, action) => {
      if (action.type === 'remove' && members.data?.data.length === 1) {
        setPagination((page) => ({ ...page, pageIndex: Math.max(0, page.pageIndex - 1) }));
      }
      await cache.invalidateQueries({ queryKey: membersKey });
      if (action.type === 'remove') {
        setRemoval(undefined);
        setNotice('Usuario eliminado del equipo.');
      } else {
        setNotice(action.isActive ? 'Acceso reactivado.' : 'Acceso desactivado.');
      }
    },
  });
  const changingPage = members.isPlaceholderData;
  const columns = useMemo<ColumnDef<MemberData>[]>(
    () => [
      {
        id: 'member',
        header: 'Usuario',
        cell: ({ row: { original } }) => (
          <div className="min-w-28">
            <p className="font-medium text-slate-900">
              {[original.firstName, original.lastName].filter(Boolean).join(' ')}
            </p>
            <p className="break-all text-xs text-muted-foreground">{original.email}</p>
          </div>
        ),
      },
      { id: 'role', header: 'Rol', accessorFn: (member) => member.role.name },
      {
        id: 'branches',
        header: 'Sucursales',
        cell: ({ row: { original } }) => {
          if (original.isOwner) return 'Todas las activas';
          const names = original.branchIds.map(
            (id) => tenant.branches.find((branch) => branch.id === id)?.name,
          );
          if (names.some((name) => name === undefined))
            return `${original.branchIds.length} asignadas`;
          return names.length ? names.join(', ') : 'Sin asignaciones';
        },
      },
      {
        id: 'status',
        header: 'Estado',
        cell: ({ row: { original } }) => (
          <Badge
            variant="outline"
            className={
              original.isActive
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-slate-200 bg-slate-100 text-slate-700'
            }
          >
            {original.isActive ? 'Activo' : 'Inactivo'}
          </Badge>
        ),
      },
      ...(canManage
        ? [
            {
              id: 'actions',
              header: 'Acceso',
              cell: ({ row: { original } }: { row: { original: MemberData } }) => (
                <PermissionGuard allowed={!original.isOwner && original.role.code !== 'OWNER'}>
                  <MemberActions
                    email={original.email}
                    isActive={original.isActive}
                    canEdit={editorReady}
                    disabled={changingAccess || changingPage}
                    onEdit={() => {
                      setNotice('');
                      resetAccessChange();
                      setEditor({ mode: 'edit', member: original });
                    }}
                    onToggle={() => {
                      setNotice('');
                      changeAccess({
                        type: 'toggle',
                        memberId: original.id,
                        isActive: !original.isActive,
                      });
                    }}
                    onRemove={() => {
                      setNotice('');
                      resetAccessChange();
                      setRemoval(original);
                    }}
                  />
                </PermissionGuard>
              ),
            },
          ]
        : []),
    ],
    [
      tenant.branches,
      canManage,
      editorReady,
      changingAccess,
      changingPage,
      changeAccess,
      resetAccessChange,
    ],
  );

  const error = roles.error ?? members.error;
  const denied = error instanceof ApiError && error.status === 403;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Usuarios y roles"
        eyebrow="Administración"
        description={`Accesos del negocio ${business.name}.`}
        actions={
          <PermissionGuard allowed={canManage}>
            <Button
              disabled={!editorReady}
              onClick={() => {
                setNotice('');
                resetAccessChange();
                setEditor({ mode: 'invite' });
              }}
            >
              <UserPlus aria-hidden="true" /> Invitar usuario
            </Button>
          </PermissionGuard>
        }
      />
      {notice && (
        <p
          role="status"
          className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          {notice}
        </p>
      )}
      {accessError && !removal && (
        <p
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {apiErrorMessage(accessError)}
        </p>
      )}
      {canManage && tenant.branchError && (
        <div className="rounded-lg border bg-white p-4">
          <ErrorState
            message="No pudimos cargar las sucursales necesarias para editar accesos."
            requestId={apiErrorRequestId(tenant.branchError)}
            onRetry={tenant.retryBranches}
            retryLabel="Reintentar sucursales"
          />
        </div>
      )}
      <DataTable
        label="Usuarios del negocio"
        columns={columns}
        rows={members.data?.data ?? emptyMembers}
        getRowId={memberId}
        emptyMessage="No hay usuarios en esta página."
        status={
          error
            ? {
                type: 'error',
                message: denied
                  ? 'Tu rol no tiene permiso para consultar usuarios de este negocio.'
                  : apiErrorMessage(error),
                requestId: apiErrorRequestId(error),
                retrying: roles.isFetching || members.isFetching,
                onRetry: denied
                  ? undefined
                  : () => void (roles.isError ? roles.refetch() : members.refetch()),
              }
            : members.isPending
              ? { type: 'loading', message: 'Cargando usuarios…' }
              : { type: 'ready', isFetching: members.isFetching }
        }
        pagination={{
          value: pagination,
          onChange: setPagination,
          total: members.data?.meta.total ?? 0,
          isChangingPage: changingPage,
        }}
      />
      {roles.isSuccess && <RolesAndPermissions roles={roles.data.data} currentRoleId={role.id} />}
      {editor && editorReady && roles.isSuccess && (
        <MemberEditor
          businessId={business.id}
          branches={tenant.branches}
          roles={roles.data.data.filter(({ code }) => code !== 'OWNER')}
          member={editor.mode === 'edit' ? editor.member : undefined}
          onClose={() => setEditor(undefined)}
          onSaved={() => {
            setEditor(undefined);
            setNotice('Acceso actualizado.');
            void cache.invalidateQueries({ queryKey: membersKey });
          }}
        />
      )}
      {removal && canManage && (
        <RemoveMemberDialog
          email={removal.email}
          businessName={business.name}
          pending={changingAccess}
          error={accessError ? apiErrorMessage(accessError) : undefined}
          onCancel={() => {
            resetAccessChange();
            setRemoval(undefined);
          }}
          onConfirm={() => changeAccess({ type: 'remove', memberId: removal.id })}
        />
      )}
    </div>
  );
}
