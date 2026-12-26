import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyApprovalDecision,
  buildAuditCsv,
  comparePermissions,
  computeChecklistProgress,
  computeContinuityImpacts,
  computeRiskSummary,
  evaluateApprovalDecision,
  filterEmployees,
  getCaseCompletionBlockers,
  hasDuplicatePendingApproval,
  neutralizeCsvCell,
} from './accessLogic';
import { ALL_SYSTEMS, INITIAL_WORKSPACE_STATE } from '../data/seedData';
import type { AccessEntitlement, WorkspaceState } from '../types';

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

test('P0-1: grant_edit upgrades existing Read Only entitlement on successor without duplicating', () => {
  const beforeCount = INITIAL_WORKSPACE_STATE.entitlements.length;
  const updated = applyApprovalDecision(
    INITIAL_WORKSPACE_STATE,
    'apr-01', // grant_edit ent-01 (SharePoint Finance Closing & Audit 2026) -> ธนกฤต วัฒนา (emp-02, currently Read Only)
    'approved',
    'นพดล รัตนชัย',
    'อนุมัติปรับเป็น Edit',
    '2026-12-25 18:02:00'
  );

  assert.equal(updated.entitlements.length, beforeCount);
  const successorEnt = updated.entitlements.find(
    (e) => e.employeeId === 'emp-02' && e.resourceName === 'Finance Closing & Audit 2026'
  );
  assert.equal(successorEnt?.permissionRole, 'Edit');
  assert.equal(successorEnt?.riskFlag, 'normal');
});

test('P0-1 + P1-2: multi-step transfer_access waits for final step then creates entitlement on successor', () => {
  // apr-04: หัวหน้าสายงาน -> เจ้าของระบบ -> IT Security
  const step1 = evaluateApprovalDecision(
    INITIAL_WORKSPACE_STATE,
    'apr-04',
    'approved',
    'นพดล รัตนชัย',
    'ผ่านขั้นหัวหน้าสายงาน',
    '2026-12-25 18:10:00',
    { enforceGuardrails: true }
  );
  assert.equal(step1.changed, true);
  assert.equal(step1.stepped, true);
  assert.equal(step1.state.approvals.find((a) => a.id === 'apr-04')?.status, 'pending');
  assert.equal(step1.state.approvals.find((a) => a.id === 'apr-04')?.approverRole, 'เจ้าของระบบ');
  // Successor MUST NOT have ERP Approver yet before final approval
  assert.equal(
    step1.state.entitlements.some(
      (e) => e.employeeId === 'emp-02' && e.resourceName.includes('AP Approver')
    ),
    false
  );

  // Step 2: เจ้าของระบบ
  const step2 = evaluateApprovalDecision(
    step1.state,
    'apr-04',
    'approved',
    'นพดล รัตนชัย',
    'เจ้าของระบบยืนยันวงเงิน',
    '2026-12-25 18:11:00',
    { enforceGuardrails: true }
  );
  assert.equal(step2.stepped, true);
  assert.equal(step2.state.approvals.find((a) => a.id === 'apr-04')?.approverRole, 'IT Security');

  // Step 3 (wrong role blocked — non-requester lacking IT Security role)
  const wrongRole = evaluateApprovalDecision(
    step2.state,
    'apr-04',
    'approved',
    'นพดล รัตนชัย',
    'พยายามอนุมัติข้ามบทบาท',
    '2026-12-25 18:12:00',
    { enforceGuardrails: true }
  );
  assert.equal(wrongRole.changed, false);
  assert.ok(wrongRole.error?.includes('IT Security'));

  // Step 3 (valid IT Security approval executes transfer!)
  const step3 = evaluateApprovalDecision(
    step2.state,
    'apr-04',
    'approved',
    'เอกชัย บุญมี',
    'IT Security อนุมัติเรียบร้อย',
    '2026-12-25 18:13:00',
    { enforceGuardrails: true }
  );
  assert.equal(step3.changed, true);
  assert.equal(step3.stepped, false);
  assert.equal(step3.state.approvals.find((a) => a.id === 'apr-04')?.status, 'approved');
  const createdEnt = step3.state.entitlements.find(
    (e) => e.employeeId === 'emp-02' && e.resourceName.includes('AP Approver')
  );
  assert.ok(createdEnt);
  assert.equal(createdEnt.permissionRole, 'Approver (ไม่เกิน 500,000 บาท)');
});

test('P0-3: enforceGuardrails blocks self-approval by requester', () => {
  const res = evaluateApprovalDecision(
    INITIAL_WORKSPACE_STATE,
    'apr-01', // requestedBy พิมพ์ลภัส ทรงธรรม, approverRole หัวหน้าสายงาน
    'approved',
    'พิมพ์ลภัส ทรงธรรม',
    'ลองอนุมัติเอง',
    '2026-12-25 18:15:00',
    { enforceGuardrails: true }
  );
  assert.equal(res.changed, false);
  assert.ok(res.error?.includes('ผู้ยื่นคำขอ'));
});

test('P0-2: getCaseCompletionBlockers blocks closing incomplete case and allows resolved case', () => {
  const initialBlockers = getCaseCompletionBlockers(INITIAL_WORKSPACE_STATE, 'case-01');
  assert.ok(initialBlockers.length >= 3);
  const codes = initialBlockers.map((b) => b.code);
  assert.ok(codes.includes('mandatory_checklist'));
  assert.ok(codes.includes('pending_approvals'));
  assert.ok(codes.includes('residual_entitlements'));
  assert.ok(codes.includes('critical_assets'));

  // Build resolved clone for case-01
  const resolved: WorkspaceState = {
    ...INITIAL_WORKSPACE_STATE,
    checklists: INITIAL_WORKSPACE_STATE.checklists.map((c) =>
      c.caseId === 'case-01' ? { ...c, completed: true, evidenceStatus: 'verified' } : c
    ),
    approvals: INITIAL_WORKSPACE_STATE.approvals.map((a) =>
      a.caseId === 'case-01' ? { ...a, status: 'approved' } : a
    ),
    entitlements: INITIAL_WORKSPACE_STATE.entitlements.filter(
      (e) =>
        !(
          e.employeeId === 'emp-01' &&
          (e.riskFlag === 'residual' || e.riskFlag === 'excess' || e.privilegeLevel === 'admin')
        )
    ),
    assets: INITIAL_WORKSPACE_STATE.assets.map((a) =>
      a.currentOwnerId === 'emp-01' ? { ...a, currentOwnerId: 'emp-02', status: 'transferred' } : a
    ),
  };

  assert.deepEqual(getCaseCompletionBlockers(resolved, 'case-01'), []);
});

test('hasDuplicatePendingApproval detects duplicates and computeContinuityImpacts finds critical dependencies', () => {
  assert.equal(
    hasDuplicatePendingApproval(INITIAL_WORKSPACE_STATE.approvals, {
      caseId: 'case-01',
      actionType: 'revoke_access',
      entitlementId: 'ent-07',
    }),
    true
  );
  assert.equal(
    hasDuplicatePendingApproval(INITIAL_WORKSPACE_STATE.approvals, {
      caseId: 'case-01',
      actionType: 'transfer_owner',
      assetId: 'ast-01',
    }),
    true
  );
  assert.equal(
    hasDuplicatePendingApproval(INITIAL_WORKSPACE_STATE.approvals, {
      caseId: 'case-01',
      actionType: 'transfer_owner',
      assetId: 'ast-99',
    }),
    false
  );

  const impacts = computeContinuityImpacts(INITIAL_WORKSPACE_STATE, 'emp-01');
  assert.ok(impacts.length >= 4);
  assert.ok(impacts.some((i) => i.system === 'ERP'));
  assert.ok(impacts.some((i) => i.system === 'Power BI'));
});

test('P0-1 (Audit #2): fail-closed guardrails reject unknown approver with no registered roles', () => {
  const res = evaluateApprovalDecision(
    INITIAL_WORKSPACE_STATE,
    'apr-01',
    'approved',
    'ผู้ใช้งานไม่ทราบสิทธิ์',
    'พยายามข้ามการตรวจบทบาท',
    '2026-12-25 18:40:00',
    { enforceGuardrails: true }
  );
  assert.equal(res.changed, false);
  assert.ok(res.error?.includes('Fail-Closed'));
});

test('P1-1 (Audit #2): permission hierarchy never downgrades successor who already holds higher role', () => {
  const source: AccessEntitlement[] = [
    {
      id: 'src-read',
      employeeId: 'e1',
      system: 'SharePoint',
      resourceName: 'Q4 Budget',
      permissionRole: 'Read',
      privilegeLevel: 'standard',
      riskFlag: 'normal',
      businessContext: '',
      lastUsed: '2026-12-20',
      systemOwner: 'Owner',
      transferable: true,
    },
  ];
  const target: AccessEntitlement[] = [
    {
      id: 'tgt-owner',
      employeeId: 'e2',
      system: 'SharePoint',
      resourceName: 'Q4 Budget',
      permissionRole: 'Owner',
      privilegeLevel: 'elevated',
      riskFlag: 'normal',
      businessContext: '',
      lastUsed: '2026-12-20',
      systemOwner: 'Owner',
      transferable: true,
    },
  ];

  const diff = comparePermissions(source, target);
  assert.equal(diff[0].category, 'already_granted');
  assert.ok(diff[0].recommendation.includes('ไม่ลดสิทธิ์'));

  // Also ensure executeApprovedAccessChange won't downgrade even if an older request arrives
  const downgradeAttempt: WorkspaceState = {
    ...INITIAL_WORKSPACE_STATE,
    entitlements: [...source, ...target],
    employees: [
      ...INITIAL_WORKSPACE_STATE.employees,
      {
        id: 'e1',
        employeeCode: 'E1',
        name: 'ต้นทาง ทดสอบ',
        nameEn: 'Src',
        email: 'src@test',
        department: 'Fin',
        role: 'Analyst',
        managerName: 'Mgr',
        status: 'offboarding',
        initials: 'ตท',
        location: 'BKK',
        lastActive: '2026-12-20',
      },
      {
        id: 'e2',
        employeeCode: 'E2',
        name: 'ปลายทาง ทดสอบ',
        nameEn: 'Tgt',
        email: 'tgt@test',
        department: 'Fin',
        role: 'Lead',
        managerName: 'Mgr',
        status: 'active',
        initials: 'ปท',
        location: 'BKK',
        lastActive: '2026-12-20',
      },
    ],
    approvals: [
      {
        id: 'apr-down',
        requestCode: 'APR-DOWN',
        caseId: 'case-01',
        actionType: 'transfer_access',
        system: 'SharePoint',
        itemName: 'Q4 Budget',
        fromEmployeeName: 'ต้นทาง ทดสอบ',
        toEmployeeName: 'ปลายทาง ทดสอบ',
        permissionDetail: 'Read',
        riskLevel: 'low',
        approverRole: 'หัวหน้าสายงาน',
        justification: 'ทดสอบกันลดสิทธิ์',
        status: 'pending',
        requestedAt: '2026-12-25 18:45:00',
        entitlementId: 'src-read',
        requestedRole: 'Read',
      },
    ],
  };

  const after = applyApprovalDecision(
    downgradeAttempt,
    'apr-down',
    'approved',
    'นพดล รัตนชัย',
    'อนุมัติ',
    '2026-12-25 18:46:00'
  );
  const tgtEnt = after.entitlements.find((e) => e.id === 'tgt-owner');
  assert.equal(tgtEnt?.permissionRole, 'Owner');
});

test('P1-2 (Audit #2): completed mandatory checklist items without verified evidence still block closing', () => {
  const unverifiedResolved: WorkspaceState = {
    ...INITIAL_WORKSPACE_STATE,
    checklists: INITIAL_WORKSPACE_STATE.checklists.map((c) =>
      c.caseId === 'case-01'
        ? { ...c, completed: true, evidenceStatus: 'pending' }
        : c
    ),
    approvals: INITIAL_WORKSPACE_STATE.approvals.map((a) =>
      a.caseId === 'case-01' ? { ...a, status: 'approved' } : a
    ),
    entitlements: INITIAL_WORKSPACE_STATE.entitlements.filter(
      (e) =>
        !(
          e.employeeId === 'emp-01' &&
          (e.riskFlag === 'residual' || e.riskFlag === 'excess' || e.privilegeLevel === 'admin')
        )
    ),
    assets: INITIAL_WORKSPACE_STATE.assets.map((a) =>
      a.currentOwnerId === 'emp-01' ? { ...a, currentOwnerId: 'emp-02', status: 'transferred' } : a
    ),
  };

  const blockers = getCaseCompletionBlockers(unverifiedResolved, 'case-01');
  assert.equal(blockers.length, 1);
  assert.ok(blockers[0].label.includes('หลักฐาน'));

  const verifiedResolved: WorkspaceState = {
    ...unverifiedResolved,
    checklists: unverifiedResolved.checklists.map((c) =>
      c.caseId === 'case-01' ? { ...c, evidenceStatus: 'verified' } : c
    ),
  };
  assert.deepEqual(getCaseCompletionBlockers(verifiedResolved, 'case-01'), []);
});

test('P1-3 (Audit #2): internal transfer case blocks closing when excess/residual privileges remain', () => {
  // case-02 (ศิริพร ชัยเจริญ) has internal_transfer and excess entitlement ent-12
  const blockers = getCaseCompletionBlockers(INITIAL_WORKSPACE_STATE, 'case-02');
  assert.ok(blockers.some((b) => b.code === 'residual_entitlements'));
});

