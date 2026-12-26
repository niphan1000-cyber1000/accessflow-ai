import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyApprovalDecision,
  buildAuditCsv,
  buildRuleBasedSummary,
  comparePermissions,
  compareSystemRoles,
  computeChecklistProgress,
  computeContinuityImpacts,
  computeRiskSummary,
  evaluateApprovalDecision,
  filterEmployees,
  getCaseCompletionBlockers,
  hasDuplicatePendingApproval,
  neutralizeCsvCell,
  evaluateBulkDecision,
  toggleChecklistItem,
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
    '2026-12-25 18:10:00'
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
    'เอกชัย บุญมี',
    'เจ้าของระบบยืนยันวงเงิน',
    '2026-12-25 18:11:00'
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
    '2026-12-25 18:12:00'
  );
  assert.equal(wrongRole.changed, false);
  assert.ok(wrongRole.error?.includes('IT Security'));

  // Step 3 (valid IT Security approval executes transfer!)
  const step3 = evaluateApprovalDecision(
    step2.state,
    'apr-04',
    'approved',
    'สุดารัตน์ แก้วมณี',
    'IT Security อนุมัติเรียบร้อย',
    '2026-12-25 18:13:00'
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

test('P0-3: mandatory guardrails block self-approval by requester', () => {
  const res = evaluateApprovalDecision(
    INITIAL_WORKSPACE_STATE,
    'apr-01', // requestedBy พิมพ์ลภัส ทรงธรรม, approverRole หัวหน้าสายงาน
    'approved',
    'พิมพ์ลภัส ทรงธรรม',
    'ลองอนุมัติเอง',
    '2026-12-25 18:15:00'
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
  assert.ok(codes.includes('active_entitlements'));
  assert.ok(codes.includes('critical_assets'));

  // Build resolved clone for case-01 (ALL active entitlements removed for offboarding)
  const resolved: WorkspaceState = {
    ...INITIAL_WORKSPACE_STATE,
    checklists: INITIAL_WORKSPACE_STATE.checklists.map((c) =>
      c.caseId === 'case-01' ? { ...c, completed: true, evidenceStatus: 'verified' } : c
    ),
    approvals: INITIAL_WORKSPACE_STATE.approvals.map((a) =>
      a.caseId === 'case-01' ? { ...a, status: 'approved' } : a
    ),
    entitlements: INITIAL_WORKSPACE_STATE.entitlements.filter(
      (e) => e.employeeId !== 'emp-01'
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
    '2026-12-25 18:40:00'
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
        sourceEmployeeId: 'e1',
        targetEmployeeId: 'e2',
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
      (e) => e.employeeId !== 'emp-01'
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

test('P0-2 (Audit #3): offboarding blocks closing even when only a standard Read Only entitlement remains', () => {
  const onlyStandardLeft: WorkspaceState = {
    ...INITIAL_WORKSPACE_STATE,
    checklists: INITIAL_WORKSPACE_STATE.checklists.map((c) =>
      c.caseId === 'case-01' ? { ...c, completed: true, evidenceStatus: 'verified' } : c
    ),
    approvals: INITIAL_WORKSPACE_STATE.approvals.map((a) =>
      a.caseId === 'case-01' ? { ...a, status: 'approved' } : a
    ),
    entitlements: [
      {
        id: 'ent-std-left',
        employeeId: 'emp-01',
        system: 'SharePoint',
        resourceName: 'Company Intranet',
        permissionRole: 'Read Only',
        privilegeLevel: 'standard',
        riskFlag: 'normal',
        businessContext: 'สิทธิ์อ่านทั่วไปที่ยังไม่ได้ปิด',
        lastUsed: '2026-12-20',
        systemOwner: 'นพดล รัตนชัย',
        transferable: false,
      },
    ],
    assets: INITIAL_WORKSPACE_STATE.assets.map((a) =>
      a.currentOwnerId === 'emp-01' ? { ...a, currentOwnerId: 'emp-02', status: 'transferred' } : a
    ),
  };

  const blockers = getCaseCompletionBlockers(onlyStandardLeft, 'case-01');
  assert.equal(blockers.length, 1);
  assert.equal(blockers[0].code, 'active_entitlements');
  assert.equal(blockers[0].count, 1);
});

test('P0-3 (Audit #3): system-scoped permission catalog flags unknown roles for manual review without overwriting', () => {
  assert.equal(compareSystemRoles('SharePoint', 'Read Only', 'Edit'), 'lower');
  assert.equal(compareSystemRoles('SharePoint', 'Owner', 'Read'), 'higher');
  assert.equal(compareSystemRoles('ERP', 'Custom Billing Approver', 'Viewer'), 'unknown');

  const source: AccessEntitlement[] = [
    {
      id: 'src-custom',
      employeeId: 'emp-01',
      system: 'ERP',
      resourceName: 'SAP Finance',
      permissionRole: 'Custom Role Alpha',
      privilegeLevel: 'standard',
      riskFlag: 'normal',
      businessContext: '',
      lastUsed: '2026-12-20',
      systemOwner: 'นพดล รัตนชัย',
      transferable: true,
    },
  ];
  const target: AccessEntitlement[] = [
    {
      id: 'tgt-custom',
      employeeId: 'emp-02',
      system: 'ERP',
      resourceName: 'SAP Finance',
      permissionRole: 'Custom Role Beta',
      privilegeLevel: 'standard',
      riskFlag: 'normal',
      businessContext: '',
      lastUsed: '2026-12-20',
      systemOwner: 'นพดล รัตนชัย',
      transferable: true,
    },
  ];

  const diff = comparePermissions(source, target);
  assert.equal(diff[0].category, 'review_required');
  assert.ok(diff[0].recommendation.includes('ไม่สามารถเทียบสิทธิ์'));

  const unknownAttempt: WorkspaceState = {
    ...INITIAL_WORKSPACE_STATE,
    entitlements: [...source, ...target],
    approvals: [
      {
        id: 'apr-unknown-role',
        requestCode: 'APR-UNK',
        caseId: 'case-01',
        actionType: 'transfer_access',
        system: 'ERP',
        itemName: 'SAP Finance',
        fromEmployeeName: 'กนกวรรณ ศรีสุข',
        toEmployeeName: 'ธนกฤต วัฒนา',
        sourceEmployeeId: 'emp-01',
        targetEmployeeId: 'emp-02',
        permissionDetail: 'Custom Role Alpha',
        riskLevel: 'low',
        approverRole: 'หัวหน้าสายงาน',
        justification: 'ทดสอบกันเขียนทับสิทธิ์ไม่รู้จัก',
        status: 'pending',
        requestedAt: '2026-12-25 18:50:00',
        entitlementId: 'src-custom',
        requestedRole: 'Custom Role Alpha',
      },
    ],
  };

  const after = applyApprovalDecision(
    unknownAttempt,
    'apr-unknown-role',
    'approved',
    'นพดล รัตนชัย',
    'อนุมัติ',
    '2026-12-25 18:51:00'
  );
  const unchangedTarget = after.entitlements.find((e) => e.id === 'tgt-custom');
  assert.equal(unchangedTarget?.permissionRole, 'Custom Role Beta');
  assert.ok(unchangedTarget?.remediationNote?.includes('ต้องตรวจสอบด้วยตนเอง'));
});

test('P1-1 (Audit #3): targetEmployeeId disambiguates employees who share the exact same display name', () => {
  const dupState: WorkspaceState = {
    ...INITIAL_WORKSPACE_STATE,
    employees: [
      ...INITIAL_WORKSPACE_STATE.employees,
      {
        id: 'emp-dup-target',
        employeeCode: 'EMP-9999',
        name: 'ธนกฤต วัฒนา', // Same display name as emp-02!
        nameEn: 'Thanakrit Duplicate',
        email: 'thanakrit.dup@company.co.th',
        department: 'จัดซื้อ',
        role: 'Procurement Officer',
        managerName: 'นพดล รัตนชัย',
        status: 'active',
        initials: 'ธว',
        location: 'กรุงเทพฯ',
        lastActive: '2026-12-25 10:00',
      },
    ],
    approvals: [
      {
        id: 'apr-dup-id',
        requestCode: 'APR-DUP',
        caseId: 'case-01',
        actionType: 'transfer_owner',
        system: 'OneDrive',
        itemName: 'Test Asset',
        fromEmployeeName: 'กนกวรรณ ศรีสุข',
        toEmployeeName: 'ธนกฤต วัฒนา',
        sourceEmployeeId: 'emp-01',
        targetEmployeeId: 'emp-dup-target',
        permissionDetail: 'โอนเจ้าของ',
        riskLevel: 'low',
        approverRole: 'หัวหน้าสายงาน',
        justification: 'ทดสอบจับคู่ด้วยรหัสพนักงาน',
        status: 'pending',
        requestedAt: '2026-12-25 18:55:00',
        assetId: 'ast-01',
      },
    ],
  };

  const after = applyApprovalDecision(
    dupState,
    'apr-dup-id',
    'approved',
    'นพดล รัตนชัย',
    'อนุมัติ',
    '2026-12-25 18:56:00'
  );
  const asset = after.assets.find((a) => a.id === 'ast-01');
  assert.equal(asset?.currentOwnerId, 'emp-dup-target');
});

test('P1-2 (Audit #3): applyApprovalDecision enforces mandatory fail-closed guardrails', () => {
  const unchanged = applyApprovalDecision(
    INITIAL_WORKSPACE_STATE,
    'apr-01',
    'approved',
    'บุคคลภายนอกไม่ทราบสิทธิ์',
    'พยายามอนุมัติผ่าน wrapper',
    '2026-12-25 18:58:00'
  );
  assert.equal(unchanged.approvals.find((a) => a.id === 'apr-01')?.status, 'pending');
});

test('P1-4 (Audit #3): neutralizeCsvCell blocks leading whitespace before formula characters', () => {
  assert.equal(neutralizeCsvCell('   =HYPERLINK("https://evil")'), `"'   =HYPERLINK(""https://evil"")"`);
  assert.equal(neutralizeCsvCell('\t+1+1'), `"'\t+1+1"`);
  assert.equal(neutralizeCsvCell('  -100'), `"'  -100"`);
  assert.equal(neutralizeCsvCell(' @SUM(A1:A2)'), `"' @SUM(A1:A2)"`);
});

test('P1-3 (Audit #3): buildRuleBasedSummary produces honest deterministic non-AI summary', () => {
  const summary = buildRuleBasedSummary(INITIAL_WORKSPACE_STATE, ALL_SYSTEMS);
  assert.ok(summary.includes('ไม่ใช่คำตอบจาก AI'));
  assert.ok(summary.includes('TR-2026-041'));
  assert.ok(summary.includes('SG-Legacy-Payroll-Admin'));
});

const NOW = '2026-12-26 10:00:00';
const seed = INITIAL_WORKSPACE_STATE;
const statusOf = (s: WorkspaceState, id: string) => s.approvals.find((a) => a.id === id)?.status;

test('bulk decision keeps every successful decision, not only the last one', () => {
  for (const decision of ['approved', 'rejected'] as const) {
    const result = evaluateBulkDecision(seed, ['apr-03', 'apr-05'], decision, 'เอกชัย บุญมี', {}, NOW);
    assert.equal(result.decided, 2);
    assert.equal(statusOf(result.state, 'apr-03'), decision);
    assert.equal(statusOf(result.state, 'apr-05'), decision);
  }
});

test('one person cannot decide two steps, and three people can finish a 3-step chain', () => {
  const step = (s: WorkspaceState, who: string) =>
    evaluateApprovalDecision(s, 'apr-04', 'approved', who, '', NOW);
  const first = step(seed, 'นพดล รัตนชัย');
  assert.equal(first.changed, true);
  assert.equal(step(first.state, 'นพดล รัตนชัย').changed, false);
  const second = step(first.state, 'เอกชัย บุญมี');
  assert.equal(second.changed, true);
  assert.equal(step(second.state, 'เอกชัย บุญมี').changed, false);
  const third = step(second.state, 'สุดารัตน์ แก้วมณี');
  assert.equal(statusOf(third.state, 'apr-04'), 'approved');
});

test('the recipient cannot approve their own access', () => {
  const state: WorkspaceState = {
    ...seed,
    approvals: seed.approvals.map((a) =>
      a.id === 'apr-01' ? { ...a, toEmployeeName: 'นพดล รัตนชัย' } : a
    ),
  };
  const result = evaluateApprovalDecision(state, 'apr-01', 'approved', 'นพดล รัตนชัย', '', NOW);
  assert.equal(result.changed, false);
});

test('approving a transfer keeps the excess flag on the source access', () => {
  let state: WorkspaceState = seed;
  for (const who of ['นพดล รัตนชัย', 'เอกชัย บุญมี', 'สุดารัตน์ แก้วมณี']) {
    state = evaluateApprovalDecision(state, 'apr-04', 'approved', who, '', NOW).state;
  }
  assert.equal(state.entitlements.find((e) => e.id === 'ent-05')?.riskFlag, 'excess');
});

test('rejecting an ownership transfer releases the pending asset', () => {
  for (const currentOwnerId of ['emp-01', null]) {
    const state: WorkspaceState = {
      ...seed,
      assets: seed.assets.map((a) =>
        a.id === 'ast-01'
          ? { ...a, currentOwnerId, status: 'transfer_pending', proposedOwnerId: 'emp-02' }
          : a
      ),
    };
    const result = evaluateApprovalDecision(state, 'apr-02', 'rejected', 'นพดล รัตนชัย', '', NOW);
    const asset = result.state.assets.find((a) => a.id === 'ast-01');
    assert.equal(asset?.status, currentOwnerId ? 'active' : 'orphaned');
    assert.equal(asset?.proposedOwnerId, undefined);
  }
});

test('ticking and unticking a checklist item are both written to the audit log', () => {
  const item = seed.checklists.find((i) => !i.completed)!;
  const on = toggleChecklistItem(seed, item.id, 'tester', NOW);
  const off = toggleChecklistItem(on.state, item.id, 'tester', NOW);
  assert.equal(on.state.checklists.find((i) => i.id === item.id)?.completed, true);
  assert.equal(off.state.checklists.find((i) => i.id === item.id)?.completed, false);
  assert.equal(off.state.auditLogs.length, seed.auditLogs.length + 2);
});

test('checklist items of a completed case cannot be changed', () => {
  const item = seed.checklists[0];
  const closed: WorkspaceState = {
    ...seed,
    cases: seed.cases.map((c) => (c.id === item.caseId ? { ...c, status: 'completed' } : c)),
  };
  const result = toggleChecklistItem(closed, item.id, 'tester', NOW);
  assert.equal(result.changed, false);
  assert.equal(result.state, closed);
});

test('every seed asset waiting for transfer has a pending request', () => {
  for (const asset of seed.assets.filter((a) => a.status === 'transfer_pending')) {
    assert.ok(seed.approvals.some((a) => a.assetId === asset.id && a.status === 'pending'), asset.id);
  }
});
