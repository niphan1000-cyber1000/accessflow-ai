import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyApprovalDecision,
  buildAuditCsv,
  comparePermissions,
  computeChecklistProgress,
  computeRiskSummary,
  filterEmployees,
  neutralizeCsvCell,
} from './accessLogic';
import { ALL_SYSTEMS, INITIAL_WORKSPACE_STATE } from '../data/seedData';
import type { AccessEntitlement } from '../types';

test('comparePermissions separates admin, residual, already granted, review, and transferable access', () => {
  const source: AccessEntitlement[] = [
    {
      id: 's1',
      employeeId: 'e1',
      system: 'SharePoint',
      resourceName: 'Docs',
      permissionRole: 'Edit',
      privilegeLevel: 'standard',
      riskFlag: 'normal',
      businessContext: '',
      lastUsed: '2026-12-20',
      systemOwner: 'Owner',
      transferable: true,
    },
    {
      id: 's2',
      employeeId: 'e1',
      system: 'Entra ID',
      resourceName: 'Admin Group',
      permissionRole: 'Admin',
      privilegeLevel: 'admin',
      riskFlag: 'residual',
      businessContext: '',
      lastUsed: '2025-01-01',
      systemOwner: 'Sec',
      transferable: false,
    },
    {
      id: 's3',
      employeeId: 'e1',
      system: 'ERP',
      resourceName: 'SAP Viewer',
      permissionRole: 'Viewer',
      privilegeLevel: 'standard',
      riskFlag: 'normal',
      businessContext: '',
      lastUsed: '2026-12-20',
      systemOwner: 'Fin',
      transferable: true,
    },
    {
      id: 's4',
      employeeId: 'e1',
      system: 'Teams',
      resourceName: 'Finance Team',
      permissionRole: 'Owner',
      privilegeLevel: 'elevated',
      riskFlag: 'normal',
      businessContext: '',
      lastUsed: '2026-12-20',
      systemOwner: 'Fin',
      transferable: true,
    },
  ];

  const target: AccessEntitlement[] = [
    {
      id: 't1',
      employeeId: 'e2',
      system: 'ERP',
      resourceName: 'SAP Viewer',
      permissionRole: 'Viewer',
      privilegeLevel: 'standard',
      riskFlag: 'normal',
      businessContext: '',
      lastUsed: '2026-12-20',
      systemOwner: 'Fin',
      transferable: true,
    },
  ];

  const diff = comparePermissions(source, target);
  assert.equal(diff[0].category, 'transfer_recommended');
  assert.equal(diff[1].category, 'revoke_privileged');
  assert.equal(diff[2].category, 'already_granted');
  assert.equal(diff[3].category, 'review_required');
});

test('computeRiskSummary computes counts accurately across seed workspace', () => {
  const summary = computeRiskSummary(INITIAL_WORKSPACE_STATE, ALL_SYSTEMS);
  assert.equal(summary.pendingTransfers, 3);
  assert.equal(summary.pendingApprovals, 5);
  assert.equal(summary.orphanedAssets, 2);
  assert.equal(summary.systemBreakdown.length, ALL_SYSTEMS.length);
  const entra = summary.systemBreakdown.find((s) => s.system === 'Entra ID');
  assert.ok(entra && entra.risky >= 2);
});

test('computeChecklistProgress handles empty and populated lists', () => {
  assert.deepEqual(computeChecklistProgress([]), {
    total: 0,
    completed: 0,
    percent: 0,
    mandatoryRemaining: 0,
  });

  const case01Items = INITIAL_WORKSPACE_STATE.checklists.filter(
    (c) => c.caseId === 'case-01'
  );
  const prog = computeChecklistProgress(case01Items);
  assert.equal(prog.total, 7);
  assert.equal(prog.completed, 3);
  assert.equal(prog.percent, 43);
  assert.equal(prog.mandatoryRemaining, 4);
});

test('neutralizeCsvCell prevents CSV formula injection and quotes properly', () => {
  assert.equal(neutralizeCsvCell('=CMD()'), `"'=CMD()"`);
  assert.equal(neutralizeCsvCell('hello "world"'), `"hello ""world"""`);
  const csv = buildAuditCsv(INITIAL_WORKSPACE_STATE.auditLogs.slice(0, 1));
  assert.ok(csv.startsWith('Timestamp,Actor,Role,Action,System,Target Employee,Detail'));
});

test('filterEmployees matches Thai name, English name, status, and department', () => {
  const byName = filterEmployees(INITIAL_WORKSPACE_STATE.employees, 'กนกวรรณ', 'all', 'all');
  assert.equal(byName.length, 1);
  assert.equal(byName[0].id, 'emp-01');

  const byStatus = filterEmployees(INITIAL_WORKSPACE_STATE.employees, '', 'offboarding', 'all');
  assert.equal(byStatus.length, 1);

  const byDept = filterEmployees(
    INITIAL_WORKSPACE_STATE.employees,
    '',
    'all',
    'การเงินและบัญชี'
  );
  assert.equal(byDept.length, 3);
});

test('applyApprovalDecision removes revoked entitlement and appends audit log', () => {
  const beforeEntCount = INITIAL_WORKSPACE_STATE.entitlements.length;
  const beforeAuditCount = INITIAL_WORKSPACE_STATE.auditLogs.length;

  const updated = applyApprovalDecision(
    INITIAL_WORKSPACE_STATE,
    'apr-03', // revoke ent-07
    'approved',
    'เอกชัย บุญมี',
    'ยืนยันเพิกถอนสิทธิ์ตกค้าง',
    '2026-12-25 18:00:00'
  );

  assert.equal(updated.entitlements.length, beforeEntCount - 1);
  assert.equal(updated.entitlements.some((e) => e.id === 'ent-07'), false);
  assert.equal(updated.auditLogs.length, beforeAuditCount + 1);
  assert.equal(
    updated.approvals.find((a) => a.id === 'apr-03')?.status,
    'approved'
  );
  assert.equal(updated.auditLogs[0].action, 'อนุมัติคำขอ APR-9014');
});

test('applyApprovalDecision transfers ownership asset when approved', () => {
  const updated = applyApprovalDecision(
    INITIAL_WORKSPACE_STATE,
    'apr-02', // transfer ast-01 to ธนกฤต วัฒนา (emp-02)
    'approved',
    'นพดล รัตนชัย',
    'อนุมัติโอนไฟล์',
    '2026-12-25 18:05:00'
  );

  const asset = updated.assets.find((a) => a.id === 'ast-01');
  assert.equal(asset?.currentOwnerId, 'emp-02');
  assert.equal(asset?.status, 'transferred');
});
