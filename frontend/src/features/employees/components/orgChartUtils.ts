import type { Employee } from '@/features/employees/types/employee.types'

export interface OrgChartNode {
  employee: Employee
  children: OrgChartNode[]
  directReportsCount: number
  totalReportsCount: number
}

export interface OrgChartBuildResult {
  roots: OrgChartNode[]
  hadCycle: boolean
}

function compareEmployees(a: Employee, b: Employee): number {
  return a.full_name.localeCompare(b.full_name)
}

/**
 * Builds a forest of org chart trees from flat employee records.
 * Guards against self-references, multi-node reporting cycles, and orphan manager IDs.
 */
export function buildOrgChartTree(employees: Employee[]): OrgChartBuildResult {
  if (employees.length === 0) {
    return { roots: [], hadCycle: false }
  }

  const sorted = [...employees].sort(compareEmployees)
  const byId = new Map<string, Employee>()
  for (const emp of sorted) {
    byId.set(emp.id, emp)
  }

  const childrenMap = new Map<string, Employee[]>()
  let hadCycle = false

  for (const emp of sorted) {
    const managerId = emp.reports_to_id
    if (!managerId || !byId.has(managerId)) {
      continue
    }
    if (managerId === emp.id) {
      hadCycle = true
      continue
    }
    const existing = childrenMap.get(managerId)
    if (existing) {
      existing.push(emp)
    } else {
      childrenMap.set(managerId, [emp])
    }
  }

  const visited = new Set<string>()

  const buildNode = (emp: Employee, ancestors: Set<string>): OrgChartNode => {
    visited.add(emp.id)
    ancestors.add(emp.id)

    const rawChildren = childrenMap.get(emp.id) ?? []
    const children: OrgChartNode[] = []
    let totalReportsCount = 0

    for (const child of rawChildren) {
      if (ancestors.has(child.id)) {
        hadCycle = true
        continue
      }
      if (visited.has(child.id)) {
        continue
      }
      const childNode = buildNode(child, ancestors)
      children.push(childNode)
      totalReportsCount += 1 + childNode.totalReportsCount
    }

    ancestors.delete(emp.id)

    return {
      employee: emp,
      children,
      directReportsCount: children.length,
      totalReportsCount,
    }
  }

  const roots: OrgChartNode[] = []

  // pass 1: natural roots (no manager, self-manager, or manager outside current dataset)
  for (const emp of sorted) {
    const managerId = emp.reports_to_id
    const isRoot = !managerId || managerId === emp.id || !byId.has(managerId)
    if (isRoot && !visited.has(emp.id)) {
      roots.push(buildNode(emp, new Set<string>()))
    }
  }

  // pass 2: promote any remaining unvisited nodes (disconnected pure cycles) to roots
  for (const emp of sorted) {
    if (!visited.has(emp.id)) {
      hadCycle = true
      roots.push(buildNode(emp, new Set<string>()))
    }
  }

  return { roots, hadCycle }
}

/** Collects all node IDs that have children, optionally capped by depth. */
export function collectExpandableNodeIds(roots: OrgChartNode[], maxDepth?: number): Set<string> {
  const ids = new Set<string>()

  const walk = (node: OrgChartNode, depth: number) => {
    if (node.children.length === 0) {
      return
    }
    if (maxDepth === undefined || depth < maxDepth) {
      ids.add(node.employee.id)
      for (const child of node.children) {
        walk(child, depth + 1)
      }
    }
  }

  for (const root of roots) {
    walk(root, 0)
  }

  return ids
}
