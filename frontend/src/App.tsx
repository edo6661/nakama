import { useQuery } from '@tanstack/react-query'
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Database,
  RefreshCw,
  Server,
  ShieldCheck,
} from 'lucide-react'
import { useState } from 'react'
import { Link, Route, Routes } from 'react-router-dom'
import { toast } from 'sonner'

import { AppShell } from '@/components/layout/AppShell'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { ApiRequestError, apiGet } from '@/lib/api'
import { cn } from '@/lib/utils'
import type { HealthStatus } from '@/types/api'

const SHELL_CAPABILITIES: ReadonlyArray<{
  layer: string
  implementation: string
  status: string
}> = [
  {
    layer: 'UI Design System',
    implementation: 'Tailwind CSS v4 + Semantic CSS Variables (Light/Dark)',
    status: 'Ready',
  },
  {
    layer: 'Server State',
    implementation: 'TanStack Query v5 + Typed Axios ApiEnvelope<T>',
    status: 'Ready',
  },
  {
    layer: 'Form & Validation',
    implementation: 'React Hook Form + Zod Resolver',
    status: 'Installed',
  },
  {
    layer: 'Authentication & RBAC',
    implementation: 'Login, Protected Routes & Quick-Login Switcher',
    status: 'Scope 05',
  },
]

function SystemStatusPage() {
  const [sampleRole, setSampleRole] = useState('hc')
  const [sampleCompany, setSampleCompany] = useState('PT Nakama Teknologi')

  const healthQuery = useQuery({
    queryKey: ['system', 'health'],
    queryFn: () => apiGet<HealthStatus>('/health'),
  })

  const healthData = healthQuery.data?.data ?? null
  const errorMessage =
    healthQuery.error instanceof ApiRequestError
      ? healthQuery.error.message
      : healthQuery.error instanceof Error
        ? healthQuery.error.message
        : 'Unable to reach backend API'

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            System Status & Core Shell
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Live connectivity check against the Nakama HRIS Go API and design system primitives.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            onClick={() => {
              void healthQuery.refetch()
            }}
            disabled={healthQuery.isFetching}
          >
            <RefreshCw
              className={cn('h-4 w-4', healthQuery.isFetching && 'animate-spin')}
              aria-hidden="true"
            />
            Check Health
          </Button>
          <Button
            onClick={() =>
              toast.success('Nakama HRIS Shell', {
                description: 'Semantic toast notifications and theme tokens are active.',
              })
            }
          >
            Test Notification
          </Button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">API Service</CardTitle>
            <Server className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            {healthQuery.isLoading ? (
              <Skeleton className="h-7 w-28" />
            ) : healthQuery.isError ? (
              <div className="flex items-center gap-2">
                <Badge variant="destructive">
                  <AlertCircle className="h-3 w-3" aria-hidden="true" />
                  Unreachable
                </Badge>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Badge variant="success">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  {healthData?.status?.toUpperCase() ?? 'OK'}
                </Badge>
                <span className="text-xs text-muted-foreground">{healthQuery.data?.message}</span>
              </div>
            )}
            <p className="mt-2 text-xs text-muted-foreground">
              Endpoint: <code>/api/v1/health</code>
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">PostgreSQL</CardTitle>
            <Database className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            {healthQuery.isLoading ? (
              <Skeleton className="h-7 w-32" />
            ) : healthQuery.isError ? (
              <p className="text-sm font-medium text-destructive">{errorMessage}</p>
            ) : (
              <div className="flex items-center gap-2">
                <span className="text-xl font-semibold capitalize text-foreground">
                  {healthData?.database ?? 'connected'}
                </span>
              </div>
            )}
            <p className="mt-2 text-xs text-muted-foreground">
              Timezone: {healthData?.timezone ?? 'Asia/Jakarta'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Last Heartbeat
            </CardTitle>
            <Activity className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            {healthQuery.isLoading ? (
              <Skeleton className="h-7 w-40" />
            ) : (
              <p className="truncate text-sm font-medium text-foreground">
                {healthData?.timestamp ?? 'Waiting for backend response'}
              </p>
            )}
            <p className="mt-2 text-xs text-muted-foreground">
              Managed via TanStack Query client
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Architecture Readiness</CardTitle>
            <CardDescription>
              Core frontend modules configured for Nakama HRIS feature-based development.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table aria-label="Frontend architecture readiness">
              <TableHeader>
                <TableRow>
                  <TableHead>Layer</TableHead>
                  <TableHead>Implementation</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {SHELL_CAPABILITIES.map((item) => (
                  <TableRow key={item.layer}>
                    <TableCell className="font-medium">{item.layer}</TableCell>
                    <TableCell className="text-muted-foreground">{item.implementation}</TableCell>
                    <TableCell>
                      <Badge variant={item.status === 'Ready' ? 'success' : 'secondary'}>
                        {item.status}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Interactive Primitives</CardTitle>
            <CardDescription>
              Token-driven form controls and native modal dialog preview.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="preview-company">Tenant Name Preview</Label>
              <Input
                id="preview-company"
                value={sampleCompany}
                onChange={(e) => setSampleCompany(e.target.value)}
                placeholder="Enter company name"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="preview-role">Role Scope Preview</Label>
              <Select
                id="preview-role"
                value={sampleRole}
                onChange={(e) => setSampleRole(e.target.value)}
              >
                <option value="super_admin">Super Admin</option>
                <option value="admin">Admin Company</option>
                <option value="hc">Human Capital (HC)</option>
                <option value="employee">Employee</option>
              </Select>
            </div>

            <Separator />

            <Dialog>
              <DialogTrigger className={buttonVariants({ variant: 'secondary' })}>
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                Inspect Token Modal
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Design Token Verification</DialogTitle>
                  <DialogDescription>
                    This modal uses the native dialog top-layer with semantic surface and border
                    tokens.
                  </DialogDescription>
                </DialogHeader>
                <div className="rounded-md border border-border bg-muted/50 p-3 text-sm">
                  <p className="font-medium text-foreground">{sampleCompany || 'Unnamed Tenant'}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Selected preview role: <span className="font-semibold">{sampleRole}</span>
                  </p>
                </div>
                <DialogFooter>
                  <DialogClose className={buttonVariants({ variant: 'outline' })}>
                    Close
                  </DialogClose>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function NotFoundPage() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
      <Badge variant="outline" className="mb-3">
        404
      </Badge>
      <h1 className="text-3xl font-bold tracking-tight text-foreground">Page Not Found</h1>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">
        The requested route does not exist in this Nakama HRIS workspace shell.
      </p>
      <Link to="/" className={cn(buttonVariants({ variant: 'default' }), 'mt-6')}>
        Back to System Status
      </Link>
    </div>
  )
}

export function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/" element={<SystemStatusPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}

export default App
