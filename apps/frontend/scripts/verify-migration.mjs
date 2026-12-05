import { verifyNotifications } from './notification-checks.mjs';
import { verifyAssistiveTechnology } from './a11y/assistive.mjs';
import { verifyDisplayModes } from './a11y/display-modes.mjs';
import { verifyVisualAccess } from './a11y/visual.mjs';
import { scanAccessibility, finishAccessibility } from './a11y/scan.mjs';
import { pickOption } from './select-control.mjs';
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import ts from 'typescript';
// Test-only HTTP fixtures model this branch's API; production imports none of them.
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM_PATH || chromium.executablePath(),
  args: ['--no-sandbox'],
});
const auditContext = await browser.newContext({
  ...(process.env.MOBILE_LAYOUT_ONLY ? { isMobile: true, hasTouch: true } : {}),
  viewport: { width: 1440, height: 950 },
  ignoreHTTPSErrors: process.env.DEVUP_ALLOW_SELF_SIGNED === '1',
});
const page = await auditContext.newPage();
const wid = '11111111-1111-4111-8111-111111111111',
  uid = '22222222-2222-4222-8222-222222222222';
const stamp = '2026-11-22T12:00:00Z';
const profile = {
  id: uid,
  username: 'Alex Morgan',
  email: 'alex@example.test',
  theme: 'light',
  isTwoFactorEnabled: false,
  emailVerified: true,
  avatarUrl: null,
  notificationBadge: true,
};
const workspace = {
  id: wid,
  ownerId: uid,
  name: 'DevUP workspace',
  description: 'Team workspace',
  archivedAt: null,
  reportingTimeZone: 'Africa/Casablanca',
};
const members = [
  { userId: uid, username: 'Alex Morgan', isOwner: true, avatarUrl: null, joinedAt: stamp },
  { userId: 'u2', username: 'Sarah Kim', isOwner: false, avatarUrl: null, joinedAt: stamp },
];
const friendPeople = {
  add: { id: '44444444-4444-4444-8444-444444444444', username: 'Maya Chen', avatarUrl: null },
  incoming: { id: '33333333-3333-4333-8333-333333333333', username: 'Noah Reed', avatarUrl: null },
  decline: { id: '77777777-7777-4777-8777-777777777777', username: 'Iris Lee', avatarUrl: null },
  sent: { id: '66666666-6666-4666-8666-666666666666', username: 'Sam Patel', avatarUrl: null },
  outside: { id: '55555555-5555-4555-8555-555555555555', username: 'Settings', avatarUrl: null },
  remove: { id: '88888888-8888-4888-8888-888888888888', username: 'Riley Jones', avatarUrl: null },
};
let friendRows = [],
  friendConversations = [],
  friendshipFailure = '';
let friendshipReads = 0,
  friendshipMutationDelay = 0,
  friendshipRenewal = 0;
function resetFriendships() {
  friendRows = [
    ['outside', 'ACCEPTED', uid],
    ['remove', 'ACCEPTED', uid],
    ['incoming', 'PENDING', friendPeople.incoming.id],
    ['decline', 'PENDING', friendPeople.decline.id],
    ['sent', 'PENDING', uid],
  ].map(([key, status, requestedById], index) => ({
    id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(index).padStart(12, '0')}`,
    otherUser: friendPeople[key],
    status,
    requestedById,
    requestedAt: stamp,
    respondedAt: status === 'ACCEPTED' ? stamp : null,
  }));
  friendConversations = [];
}
if (process.env.FRIENDSHIPS_ONLY || process.env.A11Y_ONLY || process.env.MEMBER_FRIENDSHIP_ONLY) {
  members.push(
    ...['add', 'incoming', 'decline'].map((key) => ({
      userId: friendPeople[key].id,
      username: friendPeople[key].username,
      isOwner: false,
      avatarUrl: null,
      joinedAt: stamp,
    })),
  );
  resetFriendships();
}
if (process.env.MEMBER_FRIENDSHIP_ONLY) {
  members.push(
    ...['sent', 'remove'].map((key) => ({
      userId: friendPeople[key].id,
      username: friendPeople[key].username,
      isOwner: false,
      avatarUrl: null,
      joinedAt: stamp,
    })),
  );
}
const statuses = ['BACKLOG', 'TODO', 'READY', 'IN_PROGRESS', 'REVIEW', 'DONE', 'CANCELLED'];
const tasks = statuses.slice(0, 6).map((status, i) => ({
  id: 't' + i,
  taskKey: 'TASK-' + (i + 1),
  title: [
    'Backlog idea',
    'Polish mobile layout',
    'Review release',
    'Build login page',
    'Check accessibility',
    'Write release notes',
  ][i],
  description: 'Task description',
  acceptanceCriteria: 'Reviewed and tested',
  status,
  boardColumnId: status,
  position: i,
  priority: 'MEDIUM',
  dueDate: '2026-11-25',
  dueAt: '2026-11-25T12:00:00Z',
  isBlocked: false,
  blockedReason: null,
  completedAt: status === 'DONE' ? stamp : null,
}));
const columns = statuses.map((status, i) => ({
  id: status,
  label: ['Backlog', 'To do', 'Ready', 'In progress', 'Review', 'Done', 'Cancelled'][i],
  status,
}));
let files = [
  {
    id: 'f1',
    displayName: 'Design.pdf',
    mimeType: 'application/pdf',
    sizeBytes: '2048',
    uploaderId: uid,
    createdAt: stamp,
    taskId: null,
  },
  {
    id: 'f2',
    displayName: 'Release.txt',
    mimeType: 'text/plain',
    sizeBytes: '100',
    uploaderId: 'u2',
    createdAt: stamp,
    taskId: null,
  },
];
let notes = [
  {
    id: 'n1',
    title: 'Planning notes',
    content: 'Decisions and next steps for TASK-1.',
    creatorId: uid,
    updatedAt: stamp,
    pinnedAt: null,
    revision: 1,
  },
];
const projects = [
  {
    id: 'p1',
    name: 'Workspace experience',
    ownerId: uid,
    targetDate: '2026-12-01',
    status: 'active',
    progress: { total: 5, done: 1 },
    milestones: [],
    tasks: tasks.map((t) => ({ ...t, taskNumber: Number(t.taskKey.slice(5)), milestoneId: null })),
  },
];
const commits = tasks.map((t, i) => ({
  id: 'co' + i,
  sha: String(i + 1).repeat(40),
  message: t.title,
  authorName: 'Alex Morgan',
  committedAt: stamp,
  githubUrl: 'https://github.com/example/devup/commit/' + String(i + 1).repeat(40),
}));
const activity = tasks.map((t, i) => ({
  id: 'a' + i,
  actorUserId: uid,
  actorName: 'Alex Morgan',
  actionType: 'TASK_CREATED',
  resourceType: 'task',
  resourceId: t.id,
  resourceState: 'available',
  subjectName: t.title,
  metadata: { title: t.title, taskTitle: t.title },
  createdAt: stamp,
}));
const kanban = {
  activeWipLimit: 5,
  definitionOfReady: 'Clear scope',
  definitionOfDone: 'Reviewed',
};
let syncMessages = [];
let syncFailure = false;
let syncHold = false;
let syncStarted;
const syncReleases = [];
const syncPages = [];
const syncOlder = Array.from({ length: 30 }, (_, index) => ({
  id: 'older-' + index,
  senderId: 'u2',
  content: 'Older history ' + index,
  createdAt: new Date(Date.parse(stamp) - (30 - index) * 60000).toISOString(),
}));
const chatMessages = Array.from({ length: 18 }, (_, i) => ({
  id: 'message-' + i,
  senderId: i % 4 < 2 ? 'u2' : uid,
  content:
    i === 4
      ? 'Review https://example.test/design/review?project=devup and https://[invalid'
      : i === 17
        ? 'Latest update: the chat layout is ready for review.'
        : i === 15
          ? 'Long message ' + 'Readable content with clear spacing. '.repeat(30)
          : 'Project update ' + i,
  createdAt: new Date(Date.parse(stamp) + i * 60000).toISOString(),
}));
let reportFixtureMode = 'populated',
  activityFixtureMode = 'populated';
const activityRequests = [];
const notificationSeed = () =>
  Array.from({ length: 25 }, (_, i) => ({
    id: 'notification-' + i,
    message:
      i === 2
        ? 'You were invited to Studio North'
        : i === 3
          ? 'A workspace invitation is no longer available'
          : i === 4
            ? 'A long task title ' + 'with useful context and readable wrapping '.repeat(7)
            : [
                'You were assigned to Release planning',
                'New comment on Dashboard refinements',
                'Status changed on Workspace onboarding',
              ][i % 3],
    createdAt: new Date(Date.now() - i * 3600000 - 120000).toISOString(),
    readAt: i % 3 === 0 ? stamp : null,
    type:
      i === 2 || i === 3
        ? 'WORKSPACE_INVITATION'
        : ['TASK_ASSIGNED', 'WATCHED_TASK_COMMENT', 'WATCHED_TASK_STATUS'][i % 3],
    workspaceId: wid,
    relatedResourceType: i === 2 || i === 3 ? 'workspace' : 'task',
    relatedResourceId: i === 2 ? 'invitation-2' : i === 3 ? 'invitation-3' : 't1',
    invitationStatus: i === 2 ? 'PENDING' : i === 3 ? 'EXPIRED' : undefined,
  }));
let notificationItems = notificationSeed(),
  notificationFailure = false;
let notificationPreferences = { assignments: true, comments: true, status: true };
const notificationCategories = {
  assignments: ['TASK_ASSIGNED'],
  comments: ['WATCHED_TASK_COMMENT'],
  status: ['WATCHED_TASK_STATUS'],
  invitations: ['WORKSPACE_INVITATION'],
  messages: ['DIRECT_MESSAGE'],
};
const invitationSeed = [
  {
    id: '33333333-3333-4333-8333-333333333331',
    invitedEmail: null,
    expiresAt: null,
    status: 'ACCEPTED',
  },
  {
    id: '33333333-3333-4333-8333-333333333332',
    invitedEmail: 'a.long.recipient.address.for.layout.testing@example.test',
    expiresAt: '2026-12-10T12:00:00Z',
    status: 'PENDING',
  },
  {
    id: '33333333-3333-4333-8333-333333333333',
    invitedEmail: 'expired@example.test',
    expiresAt: '2026-11-20T12:00:00Z',
    status: 'EXPIRED',
  },
  {
    id: '33333333-3333-4333-8333-333333333334',
    invitedEmail: 'declined@example.test',
    expiresAt: null,
    status: 'REJECTED',
  },
];
let teamInvitationItems = [];
const errors = [],
  unknown = [],
  writes = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(
  (token) => sessionStorage.setItem('devup.access-token', token),
  process.env.THEME_STARTUP_ONLY === '1'
    ? 'e30.' + Buffer.from(JSON.stringify({ sub: uid })).toString('base64url') + '.fixture'
    : 'test-contract-token',
);
const socketEvents = [];
let joinedWorkspace = false;
await page.route('**/socket.io/**', async (route) => {
  if (
    !process.env.TOAST_ONLY &&
    !process.env.UNIFIED_NOTIFICATIONS_ONLY &&
    !process.env.FRONTEND_STRESS_ONLY
  )
    return route.fulfill({
      body:
        route.request().method() === 'POST'
          ? 'ok'
          : '0' +
            JSON.stringify({ sid: 'test', upgrades: [], pingInterval: 25000, pingTimeout: 20000 }),
      contentType: 'text/plain',
    });
  const req = route.request(),
    url = new URL(req.url());
  if (req.method() === 'POST') {
    for (const packet of (req.postData() ?? '').split('\x1e')) {
      if (packet.startsWith('40'))
        socketEvents.push(
          '40' + JSON.stringify({ sid: 'test' }),
          '42' + JSON.stringify(['workspace-chat.ready']),
        );
      const join = packet.match(/^42(\d+)\["workspace-chat.join"/);
      if (join) {
        joinedWorkspace = true;
        socketEvents.push('43' + join[1] + '[true]');
      }
    }
    return route.fulfill({ body: 'ok', contentType: 'text/plain' });
  }
  if (!url.searchParams.has('sid'))
    return route.fulfill({
      body:
        '0' +
        JSON.stringify({ sid: 'test', upgrades: [], pingInterval: 25000, pingTimeout: 20000 }),
      contentType: 'text/plain',
    });
  await new Promise((resolve) => setTimeout(resolve, 100));
  return route.fulfill({
    body: socketEvents.splice(0).join('\x1e') || '2',
    contentType: 'text/plain',
  });
});
let mobileEmptyGithub = false;
let fileRenameFailure = 0;
let fileRenameDelay = 0;
const apiFixture = async (route) => {
  const request = route.request(),
    url = new URL(request.url()),
    path = url.pathname.slice(5),
    method = request.method();
  const multipart = request.headers()['content-type']?.includes('multipart/form-data');
  const body = method === 'GET' || multipart ? {} : (request.postDataJSON?.() ?? {});
  const json = (value) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(value) });
  if (method !== 'GET') writes.push({ path, method, body });
  if (
    !process.env.FRIENDSHIPS_ONLY &&
    !process.env.UNIFIED_NOTIFICATIONS_ONLY &&
    !process.env.A11Y_ONLY &&
    !process.env.MEMBER_PROFILE_ONLY &&
    !process.env.MEMBER_FRIENDSHIP_ONLY &&
    path === 'friendships/requests' &&
    method === 'GET'
  )
    return json([]);
  if (
    (process.env.FRIENDSHIPS_ONLY ||
      process.env.UNIFIED_NOTIFICATIONS_ONLY ||
      process.env.A11Y_ONLY ||
      process.env.MEMBER_PROFILE_ONLY ||
      process.env.MEMBER_FRIENDSHIP_ONLY) &&
    path.startsWith('friendships')
  ) {
    assert.equal(request.headers().authorization, 'Bearer test-contract-token');
    const fail = (status) =>
      route.fulfill({
        status,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Relationship changed' }),
      });
    if (method === 'GET') {
      if (path === 'friendships/requests') friendshipReads++;
      if (friendshipFailure === 'rate')
        return route.fulfill({
          status: 429,
          headers: { 'Retry-After': '90' },
          contentType: 'application/json',
          body: JSON.stringify({ message: 'Too many requests' }),
        });
      if (friendshipFailure === 'load') return fail(503);
      assert.ok(path === 'friendships' || path === 'friendships/requests');
      return json(
        friendRows.filter(
          (row) => row.status === (path === 'friendships' ? 'ACCEPTED' : 'PENDING'),
        ),
      );
    }
    assert.deepEqual(body, {});
    if (friendshipMutationDelay)
      await new Promise((resolve) => setTimeout(resolve, friendshipMutationDelay));
    if (friendshipFailure === 'server') {
      friendshipFailure = '';
      return fail(500);
    }
    if (friendshipFailure === 'conflict') {
      friendshipFailure = '';
      return fail(409);
    }
    const parts = path.split('/');
    if (method === 'POST' && parts[1] === 'requests' && parts.length === 3) {
      const user = Object.values(friendPeople).find((person) => person.id === parts[2]);
      assert.ok(user, 'Friend requests use an existing user UUID');
      if (
        friendRows.some(
          (row) => row.otherUser.id === user.id && ['ACCEPTED', 'PENDING'].includes(row.status),
        )
      )
        return fail(409);
      const row = {
        id: 'bbbbbbbb-bbbb-4bbb-8bbb-000000000000',
        otherUser: user,
        requestedById: uid,
        status: 'PENDING',
        requestedAt: stamp,
        respondedAt: null,
      };
      friendRows.push(row);
      return json(row);
    }
    if (parts[1] === 'requests') {
      const row = friendRows.find((row) => row.id === parts[2]);
      assert.ok(row);
      if (row.status !== 'PENDING') return fail(409);
      if (method === 'DELETE') {
        assert.equal(row.requestedById, uid);
        row.status = 'CANCELLED';
        return route.fulfill({ status: 204 });
      }
      assert.equal(method, 'POST');
      assert.notEqual(row.requestedById, uid);
      assert.ok(['accept', 'reject'].includes(parts[3]));
      row.status = parts[3] === 'accept' ? 'ACCEPTED' : 'REJECTED';
      row.respondedAt = stamp;
      return json(row);
    }
    assert.equal(method, 'DELETE');
    assert.equal(parts.length, 2);
    const before = friendRows.length;
    friendRows = friendRows.filter(
      (row) => !(row.otherUser.id === parts[1] && row.status === 'ACCEPTED'),
    );
    assert.equal(friendRows.length, before - 1);
    return route.fulfill({ status: 204 });
  }
  if (
    (process.env.FRIENDSHIPS_ONLY || process.env.A11Y_ONLY) &&
    path.startsWith('direct-conversations')
  ) {
    if (path === 'direct-conversations') return json(friendConversations);
    if (path.endsWith('/unread-count')) return json({ count: 0 });
    if (method === 'POST') {
      assert.equal(path, 'direct-conversations/' + friendPeople.outside.id);
      const item = {
        id: 'cccccccc-cccc-4ccc-8ccc-000000000000',
        otherUserId: friendPeople.outside.id,
        otherUsername: friendPeople.outside.username,
        lastMessageAt: null,
        unreadCount: 0,
      };
      friendConversations = [item];
      return json(item);
    }
    if (path.endsWith('/read')) return json({});
    if (path.includes('/messages')) return json([]);
  }
  if (path === 'auth/profile') return json(profile);
  if (path === 'workspaces')
    return json(
      process.env.CHAT_AVATARS
        ? [workspace, { ...workspace, id: 'avatar-workspace' }]
        : [workspace],
    );
  if (path === `workspaces/${wid}`) {
    if (method === 'PATCH') Object.assign(workspace, body);
    return json(workspace);
  }
  if (path === `users/${uid}` && method === 'PATCH') {
    const unknownKeys = Object.keys(body).filter(
      (key) =>
        !['username', 'email', 'theme', 'notificationBadge', 'avatarUrl', 'avatarImage'].includes(
          key,
        ),
    );
    assert.deepEqual(unknownKeys, [], 'Profile follows target DTO');
    if (body.avatarImage) {
      assert.ok(!('avatarUrl' in body));
      const jpeg = Buffer.from(body.avatarImage.split(',')[1], 'base64');
      assert.ok(jpeg.length <= 24 * 1024);
      assert.equal(jpeg[0], 255);
      assert.equal(jpeg[1], 216);
      assert.equal(jpeg.at(-1), 217);
      profile.avatarUrl = body.avatarImage;
    }
    Object.assign(
      profile,
      Object.fromEntries(Object.entries(body).filter(([key]) => key !== 'avatarImage')),
    );
    return json(profile);
  }
  if (path === 'auth/2fa/request-enable') return route.fulfill({ status: 204 });
  if (path === 'auth/2fa/confirm-enable') {
    assert.equal(body.code, '123456');
    profile.isTwoFactorEnabled = true;
    return json(profile);
  }
  if (path === 'auth/2fa/disable') {
    profile.isTwoFactorEnabled = false;
    return json(profile);
  }
  if (process.env.DROPDOWNS_ONLY && path.endsWith('/tasks') && method === 'POST') {
    assert.equal(body.assigneeId, 'member-15');
    assert.equal(body.priority, 'URGENT');
    const task = { ...tasks[0], id: 'dropdown-' + tasks.length, title: body.title };
    tasks.push(task);
    return json(task);
  }
  if (path.endsWith('/board'))
    return json({
      columns: statuses.map((status) => ({
        status,
        tasks: tasks.filter((t) => t.status === status),
      })),
      boardColumns: columns,
      activeCount: 2,
      activeWipLimit: 5,
      reportingTimeZone: 'Africa/Casablanca',
      assigneesByTaskId: Object.fromEntries(tasks.map((t) => [t.id, uid])),
    });
  if (path.endsWith('/members')) {
    if (process.env.CHAT_AVATARS)
      return json(
        path.includes('avatar-workspace')
          ? members.map((member) => ({ ...member, avatarUrl: '/devup.svg' }))
          : members.filter((member) => member.userId !== 'u2'),
      );
    return json(members);
  }
  if (path.endsWith('/kanban-settings')) {
    if (method === 'PATCH') Object.assign(kanban, body);
    return json(kanban);
  }
  if (path.includes('/analytics') && process.env.ANALYTICS_ONLY) {
    if (reportFixtureMode === 'error')
      return route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Report unavailable' }),
      });
    const days = Number(url.searchParams.get('days') ?? 30);
    const rows =
      reportFixtureMode === 'empty'
        ? []
        : Array.from({ length: days }, (_, i) => ({
            day: new Date(Date.parse(stamp) - (days - 1 - i) * 86400000).toISOString().slice(0, 10),
            completed: i % 5 === 0 ? 2 : i % 3 === 0 ? 1 : 0,
            counts: {
              BACKLOG: 3,
              TODO: 2,
              READY: 2,
              IN_PROGRESS: 2,
              REVIEW: 1,
              DONE: i + 1,
              CANCELLED: 0,
            },
          }));
    return json({
      timeZone: 'Africa/Casablanca',
      asOf: stamp,
      rows,
      completions: rows
        .filter((row) => row.completed)
        .map((row, i) => ({
          id: tasks[i % tasks.length].id,
          title: tasks[i % tasks.length].title,
          day: row.day,
          at: stamp,
          deleted: i === 1,
        })),
      durations: tasks.slice(0, 3).map((task, i) => ({
        id: task.id,
        title: task.title,
        progressMs: (i + 1) * 3600000,
        reviewMs: (i + 1) * 60000,
      })),
      flowTasks: tasks,
    });
  }
  if (path.includes('/analytics'))
    return json({
      timeZone: 'Africa/Casablanca',
      asOf: stamp,
      rows: [
        {
          day: '2026-11-22',
          completed: 1,
          counts: Object.fromEntries(statuses.map((s) => [s, 1])),
        },
      ],
      completions: [],
      durations: [],
      flowTasks: tasks,
    });
  if ((path.includes('/activities') || path.includes('/audit')) && process.env.ACTIVITY_ONLY) {
    activityRequests.push(Object.fromEntries(url.searchParams));
    if (activityFixtureMode === 'error')
      return route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Activity unavailable' }),
      });
    const now = new Date();
    now.setUTCHours(12, 0, 0, 0);
    let rows =
      activityFixtureMode === 'empty'
        ? []
        : Array.from({ length: 8 }, (_, i) => ({
            id: 'event-' + i,
            actorUserId: i === 2 ? 'u2' : i === 3 ? null : uid,
            actorName: i === 3 ? 'Workspace' : i === 2 ? 'Sarah Kim' : 'Alex Morgan',
            actionType: [
              'TASK_STATUS_CHANGED',
              'FILE_UPLOADED',
              'NOTE_CREATED',
              'TASK_DELETED',
              'TASK_ASSIGNED',
              'NOTE_UPDATED',
              'FILE_RENAMED',
              'MEMBER_JOINED',
            ][i],
            resourceType: [
              'task',
              'workspace_file',
              'note',
              'task',
              'task',
              'note',
              'workspace_file',
              'workspace_membership',
            ][i],
            resourceId: i === 2 ? 'n1' : i === 1 ? 'f1' : 't1',
            resourceState: i === 3 ? 'deleted' : 'available',
            subjectName: 'Workspace item',
            metadata: {
              title:
                i === 0
                  ? 'Polish mobile layout'
                  : i === 1
                    ? 'Design.pdf'
                    : i === 2
                      ? 'Planning notes'
                      : i === 3
                        ? 'Archived experiment'
                        : 'Example workspace update ' + i,
              ...(i === 0 ? { fromStatus: 'TODO', toStatus: 'IN_PROGRESS' } : {}),
            },
            createdAt: new Date(
              now.getTime() - [0, 0, 1, 3, 4, 5, 6, 7][i] * 86400000 - i * 60000,
            ).toISOString(),
          }));
    if (path.includes('/audit'))
      rows = rows.slice(0, 1).map((event) => ({
        ...event,
        actionType: 'AUDIT_WORKSPACE_RESTORED',
        resourceType: 'workspace_archive',
      }));
    const category = url.searchParams.get('category');
    if (category)
      rows = rows.filter(
        (event) =>
          ({
            tasks: 'task',
            files: 'workspace_file',
            notes: 'note',
            members: 'workspace_membership',
          })[category] === event.resourceType,
      );
    const actor = url.searchParams.get('actorUserId');
    if (actor) rows = rows.filter((event) => event.actorUserId === actor);
    if (url.searchParams.get('from'))
      rows = rows.filter(
        (event) => Date.parse(event.createdAt) >= Date.parse(url.searchParams.get('from')),
      );
    if (url.searchParams.get('before'))
      rows = rows.filter(
        (event) => Date.parse(event.createdAt) < Date.parse(url.searchParams.get('before')),
      );
    if (url.searchParams.has('limit')) return json(rows);
    const pageNumber = Number(url.searchParams.get('page') ?? 1);
    return json({
      items: rows.slice((pageNumber - 1) * 4, pageNumber * 4),
      hasNext: rows.length > pageNumber * 4,
    });
  }
  if (path.includes('/activities') || path.includes('/audit'))
    return json(
      url.searchParams.has('limit')
        ? activity
        : { items: activity, total: activity.length, page: 1, limit: 20 },
    );
  if (process.env.NOTIFICATIONS_ONLY === '1' && path.startsWith('notifications')) {
    if (path === 'notifications/unread-count')
      return json({ count: notificationItems.filter((item) => !item.readAt).length });
    if (path === 'notifications/preferences') {
      if (method === 'PATCH') {
        assert.deepEqual(Object.keys(body).sort(), ['category', 'enabled']);
        assert.ok(body.category in notificationPreferences);
        notificationPreferences[body.category] = body.enabled;
      }
      return json(notificationPreferences);
    }
    if (path === 'notifications/read-all' && method === 'PATCH') {
      notificationItems.forEach((item) => (item.readAt = stamp));
      return json({ updated: notificationItems.length });
    }
    const mark = /^notifications\/([^/]+)\/read$/.exec(path);
    if (mark && method === 'PATCH') {
      const item = notificationItems.find((item) => item.id === mark[1]);
      assert.ok(item);
      item.readAt = stamp;
      return json(item);
    }
    assert.equal(path, 'notifications');
    assert.equal(method, 'GET');
    if (notificationFailure) {
      notificationFailure = false;
      return route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Unavailable' }),
      });
    }
    assert.equal(url.searchParams.get('limit'), '20');
    const pageNumber = Number(url.searchParams.get('page') ?? 1);
    assert.ok(pageNumber >= 1);
    assert.ok(['true', 'false'].includes(url.searchParams.get('unreadOnly')));
    const category = url.searchParams.get('category');
    if (category)
      assert.ok(
        category in notificationCategories,
        'Only supported notification categories are sent',
      );
    const items = notificationItems.filter(
      (item) =>
        (url.searchParams.get('unreadOnly') !== 'true' || !item.readAt) &&
        (!category || notificationCategories[category].includes(item.type)),
    );
    return json(items.slice((pageNumber - 1) * 20, pageNumber * 20));
  }
  if (
    process.env.NOTIFICATIONS_ONLY === '1' &&
    path.includes('/invitations/') &&
    method === 'PATCH'
  ) {
    const match = /^workspaces\/([^/]+)\/invitations\/([^/]+)\/(accept|reject)$/.exec(path);
    assert.ok(match);
    assert.equal(match[1], wid);
    const item = notificationItems.find((item) => item.relatedResourceId === match[2]);
    assert.ok(item);
    item.invitationStatus = match[3] === 'accept' ? 'ACCEPTED' : 'REJECTED';
    return json({});
  }
  if (path.endsWith('/unread-count')) return json({ count: 0 });
  if (path.startsWith('notifications')) return json([]);
  if (process.env.SEPARATORS_ONLY === '1') {
    if (path.endsWith('/invitations') && method === 'GET') return json(teamInvitationItems);
    const cancellation = /^workspaces\/([^/]+)\/invitations\/([^/]+)\/cancel$/.exec(path);
    if (cancellation) {
      assert.equal(method, 'PATCH');
      assert.equal(cancellation[1], wid);
      const invitation = teamInvitationItems.find((item) => item.id === cancellation[2]);
      assert.ok(invitation);
      invitation.status = 'CANCELLED';
      return json({});
    }
  }
  if (path.endsWith('/invitations')) return json([]);
  if (process.env.MEMBER_PROFILE_ONLY && path === 'direct-conversations/u2' && method === 'POST') {
    return json({
      id: 'member-dm',
      otherUserId: 'u2',
      otherUsername: 'Sarah Kim',
      lastMessageAt: null,
      unreadCount: 0,
    });
  }
  if (path === 'direct-conversations')
    return json(
      process.env.CHAT_ONLY || process.env.CHAT_SYNC_ONLY
        ? [
            {
              id: 'dm1',
              otherUserId: 'u2',
              otherUsername: 'Sarah Kim',
              lastMessageAt: stamp,
              unreadCount: 2,
            },
          ]
        : [],
    );
  if (process.env.CHAT_SYNC_ONLY && path.endsWith('/messages') && method === 'GET') {
    const number = Number(new URL(route.request().url()).searchParams.get('page') || 1);
    syncPages.push(number);
    const items = path.startsWith('direct-')
      ? []
      : number === 1
        ? [...syncMessages]
        : number === 2
          ? syncOlder
          : [];
    const failure = syncFailure;
    if (syncHold && number === 1) {
      await new Promise((resolve) => {
        syncReleases.push(resolve);
        syncStarted?.();
      });
    }
    if (failure) return route.fulfill({ status: 503, json: { message: 'Temporary chat failure' } });
    return json(items);
  }
  if (process.env.FRONTEND_STRESS_ONLY && path.endsWith('/messages') && method === 'GET') {
    if (path.startsWith('direct-')) return json([]);
    const limit = Number(url.searchParams.get('limit') ?? 30);
    const end = Math.max(
      0,
      chatMessages.length - (Number(url.searchParams.get('page') ?? 1) - 1) * limit,
    );
    return json(chatMessages.slice(Math.max(0, end - limit), end));
  }
  if (path.endsWith('/messages')) {
    if (
      !process.env.FRONTEND_XSS_ONLY &&
      !process.env.CHAT_ONLY &&
      !process.env.MOBILE_LAYOUT_ONLY &&
      !process.env.MEMBER_PROFILE_ONLY
    )
      return json([]);
    if (method === 'POST') {
      assert.deepEqual(Object.keys(body).sort(), ['content', 'replyToId', 'requestId'].sort());
      const sent = {
        id: 'sent-message',
        senderId: uid,
        content: body.content,
        createdAt: new Date().toISOString(),
      };
      chatMessages.push(sent);
      return json(sent);
    }
    return json(path.startsWith('direct-') ? [] : chatMessages);
  }
  if (
    (process.env.CHAT_ONLY ||
      process.env.TOAST_ONLY ||
      process.env.MOBILE_LAYOUT_ONLY ||
      process.env.MEMBER_PROFILE_ONLY ||
      process.env.CHAT_SYNC_ONLY ||
      process.env.FRONTEND_STRESS_ONLY) &&
    path.endsWith('/read')
  )
    return json({});
  if (path.endsWith('/github/statistics/commits'))
    return json({
      days: 30,
      timezone: 'UTC',
      total: 12,
      items: [
        { date: '2026-11-21', commits: 4 },
        { date: '2026-11-22', commits: 8 },
      ],
    });
  if (path.endsWith('/github/contributors') || path.endsWith('/github/collaborators'))
    return json([
      {
        login: 'alex-morgan',
        avatarUrl: '/devup.svg',
        profileUrl: 'https://github.com/example',
        role: 'admin',
        isOwner: true,
        contributions: 12,
      },
    ]);
  if (process.env.MOBILE_LAYOUT_ONLY && mobileEmptyGithub && path.endsWith('/github/repository'))
    return json(null);
  if (path.endsWith('/github/repository'))
    return json({
      fullName: 'example/devup',
      defaultBranch: 'main',
      repositoryUrl: 'https://github.com/example/devup',
      lastSyncedAt: stamp,
      githubRepositoryId: '1',
    });
  if (path.endsWith('/github/branches'))
    return json([
      { name: 'main', sha: '1'.repeat(40), protected: true },
      { name: 'feature/design', sha: '2'.repeat(40), protected: false },
    ]);
  if (path.endsWith('/github/commits'))
    return json({
      items: commits,
      total: 5,
      page: Number(url.searchParams.get('page') ?? 1),
      limit: 20,
    });
  if (path.endsWith('/github/sync')) return json({ synced: 5 });
  if (path.endsWith('/projects')) return json(projects);
  if (path.includes('/files')) {
    const id = path.split('/files/')[1]?.split('/')[0];
    if (path.endsWith('/download'))
      return route.fulfill({ body: 'File contents', contentType: 'text/plain' });
    if (method === 'POST') {
      assert.equal(request.headers().authorization, 'Bearer test-contract-token');
      assert.ok(multipart, 'Uploads retain multipart encoding');
      const uploaded = {
        id: 'f3',
        displayName: 'Upload check.txt',
        mimeType: 'text/plain',
        sizeBytes: '18',
        uploaderId: uid,
        createdAt: stamp,
        taskId: null,
      };
      files.push(uploaded);
      return json(uploaded);
    }
    if (method === 'PATCH') {
      assert.deepEqual(Object.keys(body), ['displayName'], 'Rename uses the current DTO');
      if (fileRenameDelay) await new Promise((resolve) => setTimeout(resolve, fileRenameDelay));
      if (fileRenameFailure)
        return route.fulfill({
          status: fileRenameFailure,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'Rename unavailable' }),
        });
      const target = files.find((file) => file.id === id);
      assert(target);
      target.displayName = body.displayName;
      return json(target);
    }
    if (method === 'DELETE') {
      files = files.filter((file) => file.id !== id);
      return route.fulfill({ status: 204 });
    }
    if (id) return json(files.find((f) => f.id === id));
    const unsupported = [...url.searchParams.keys()].filter(
      (key) => !['page', 'limit'].includes(key),
    );
    if (unsupported.length)
      return route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({
          message: unsupported.map((key) => 'property ' + key + ' should not exist'),
        }),
      });
    const start =
      (Number(url.searchParams.get('page') ?? 1) - 1) * Number(url.searchParams.get('limit') ?? 20);
    return json(files.slice(start, start + Number(url.searchParams.get('limit') ?? 20)));
  }
  if (path.includes('/notes')) {
    const id = path.split('/notes/')[1]?.split('/')[0];
    if (path.endsWith('/revisions')) return json([]);
    if (method === 'POST') {
      const note = {
        id: 'n' + (notes.length + 1),
        ...body,
        creatorId: uid,
        pinnedAt: null,
        revision: 1,
        updatedAt: stamp,
      };
      notes.push(note);
      return json(note);
    }
    if (method === 'PATCH') {
      const n = notes.find((n) => n.id === id);
      assert.ok(!('revision' in body), 'Notes use the current update DTO');
      Object.assign(
        n,
        body,
        { updatedAt: stamp },
        'pinned' in body ? { pinnedAt: body.pinned ? stamp : null } : {},
      );
      return json(n);
    }
    if (id) return json(notes.find((n) => n.id === id));
    const unsupported = [...url.searchParams.keys()].filter(
      (key) => !['page', 'limit'].includes(key),
    );
    if (unsupported.length)
      return route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Unsupported Notes query' }),
      });
    const start =
      (Number(url.searchParams.get('page') ?? 1) - 1) * Number(url.searchParams.get('limit') ?? 20);
    return json(notes.slice(start, start + Number(url.searchParams.get('limit') ?? 20)));
  }
  if (path.endsWith('/assignment')) return json({ userId: uid });
  if (path.endsWith('/comments') || path.endsWith('/dependencies')) return json([]);
  if (path.endsWith('/saved-views') || path.endsWith('/backlog-views')) return json([]);
  if (path.includes('/transition')) {
    assert.ok(!('boardColumnId' in body), 'Current transition DTO is status-only');
    return json({});
  }
  if (path.startsWith('tasks/') && method === 'PATCH')
    return json({ ...tasks.find((t) => t.id === path.split('/')[1]), ...body });
  if (path.startsWith('tasks/') && method === 'GET')
    return json(tasks.find((t) => t.id === path.split('/')[1]));
  unknown.push({ path, method });
  return route.fulfill({
    status: 404,
    contentType: 'application/json',
    body: JSON.stringify({ message: 'No test fixture: ' + path }),
  });
};
const stressState = { delayMs: 0, failureSuffix: '', inFlight: 0, peakInFlight: 0, requests: [] };
await page.route('**/api/**', async (route) => {
  if (!process.env.FRONTEND_STRESS_ONLY) return apiFixture(route);
  const request = route.request();
  const entry = {
    path: new URL(request.url()).pathname.slice(5),
    method: request.method(),
    startedAt: Date.now(),
  };
  stressState.requests.push(entry);
  stressState.inFlight++;
  stressState.peakInFlight = Math.max(stressState.peakInFlight, stressState.inFlight);
  try {
    if (stressState.delayMs)
      await new Promise((resolve) => setTimeout(resolve, stressState.delayMs));
    if (
      request.method() === 'GET' &&
      stressState.failureSuffix &&
      entry.path.endsWith(stressState.failureSuffix)
    ) {
      entry.injectedFailure = true;
      return await route.fulfill({ status: 503, json: { message: 'Injected stress-test outage' } });
    }
    return await apiFixture(route);
  } finally {
    entry.durationMs = Date.now() - entry.startedAt;
    stressState.inFlight--;
  }
});
const root =
  (process.env.DEVUP_APP_URL || 'http://localhost:5182') + '/workspaces/' + wid + '?page=';
await fs.mkdir('/tmp/devup-migration-artifacts', { recursive: true });
try {
  if (process.env.FRONTEND_XSS_ONLY === '1') {
    const { verifyFrontendXss } = await import('./frontend-xss-checks.mjs');
    await verifyFrontendXss({ page, root, notes, files, members, errors, profile, chatMessages });
    await browser.close();
    process.exit(0);
  }
  if (process.env.MUI_LAYOUT_ONLY === '1') {
    const { verifyMuiLayouts } = await import('./mui-layout-checks.mjs');
    await verifyMuiLayouts({ page, root, projects });
    await browser.close();
    process.exit(0);
  }
  if (process.env.FRONTEND_STRESS_ONLY === '1') {
    const { runFrontendStress } = await import('./stress/frontend-stress.mjs');
    await runFrontendStress({
      page,
      browser,
      context: auditContext,
      root,
      state: stressState,
      fixtures: {
        tasks,
        members,
        projects,
        notes,
        chatMessages,
        uid,
        wid,
        stamp,
        setFiles: (value) => {
          files = value;
        },
        emit: (event, message) => socketEvents.push('42' + JSON.stringify([event, message])),
      },
      errors,
      unknown,
    });
    process.exit(0);
  }
  if (process.env.LANDING_LANGUAGE_ONLY === '1') {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const landingUrl = new URL(root).origin + '/';
    for (const width of [1440, 768, 375, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(landingUrl);
      const trigger = page.locator('.landing-header-controls [role=combobox]');
      await trigger.waitFor();
      assert.equal(
        (await trigger.textContent()).trim(),
        '',
        'Navbar language trigger is icon-only',
      );
      assert.equal(await trigger.locator('svg').count(), 1);
      const buttonBox = await trigger.boundingBox();
      const iconBox = await trigger.locator('svg').boundingBox();
      assert.ok(
        Math.abs(iconBox.x + iconBox.width / 2 - buttonBox.x - buttonBox.width / 2) < 2,
        'Globe stays centered in its button',
      );
      assert.ok(
        buttonBox.width >= 44 && buttonBox.height >= 44,
        'Language control has a touch-sized target',
      );
      await trigger.click();
      const popup = page.locator('.wu-select-popup:popover-open');
      await popup.getByRole('option', { name: 'Français', exact: true }).click();
      await page.waitForFunction(() => document.documentElement.lang === 'fr');
      assert.equal(await page.evaluate(() => localStorage.getItem('devup.language')), 'fr');
      await popup.waitFor({ state: 'hidden' });
      await trigger.press('ArrowDown');
      await popup.waitFor();
      assert.equal(
        await popup
          .getByRole('option', { name: 'Français', exact: true })
          .getAttribute('aria-selected'),
        'true',
      );
      await trigger.press('Escape');
      await popup.waitFor({ state: 'hidden' });
      assert.ok(
        await trigger.evaluate((element) => document.activeElement === element),
        'Escape restores focus to the globe',
      );
      await trigger.click();
      await popup.getByRole('option', { name: 'Español', exact: true }).click();
      await page.waitForFunction(() => document.documentElement.lang === 'es');
      await page.reload();
      await trigger.waitFor();
      assert.equal(
        await page.evaluate(() => document.documentElement.lang),
        'es',
        'Language survives reload',
      );
      await trigger.click();
      await popup.getByRole('option', { name: 'English', exact: true }).click();
      await page.waitForFunction(() => document.documentElement.lang === 'en');
      await trigger.click();
      await page.mouse.click(5, 200);
      await popup.waitFor({ state: 'hidden' });
      assert.equal(await page.locator('.landing-menu-trigger').isVisible(), width <= 700);
      const dimensions = await page.evaluate(() => ({
        width: innerWidth,
        scroll: document.documentElement.scrollWidth,
      }));
      assert.ok(dimensions.scroll <= dimensions.width + 1, 'Landing remains within viewport');
      await page.screenshot({
        path: `/tmp/devup-migration-artifacts/landing-language-${width}.png`,
      });
    }
    assert.deepEqual(errors, []);
    console.log(
      'Landing language button passed: icon-only control, all three languages, active selection, saved preference, keyboard/Escape, outside dismissal and desktop/mobile widths.',
    );
    process.exit(0);
  }
  if (process.env.CHAT_SYNC_ONLY === '1') {
    await page.clock.install();
    syncFailure = true;
    await page.goto(root + 'chat');
    await page.locator('.wu-messages [role=alert]').waitFor();
    assert.equal(
      await page.getByText('Loading messages…', { exact: true }).count(),
      0,
      'Initial failure stops loading and allows retry',
    );
    syncFailure = false;
    await page.getByRole('button', { name: 'Try again', exact: true }).click();
    const empty = page.locator('.wu-chat-empty-conversation');
    await empty.waitFor();
    await page.evaluate(() => {
      window.initialEmpty = document.querySelector('.wu-chat-empty-conversation');
    });
    async function beginRefresh() {
      syncHold = true;
      const started = new Promise((resolve) => {
        syncStarted = resolve;
      });
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await started;
    }
    async function finishRefresh() {
      const response = page.waitForResponse((response) =>
        response.url().includes('/messages?page=1'),
      );
      syncHold = false;
      for (const release of syncReleases.splice(0)) release();
      await response;
      await page.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
      );
    }
    function expectNoLoading() {
      return page
        .getByText('Loading messages…', { exact: true })
        .count()
        .then((count) => assert.equal(count, 0));
    }
    await beginRefresh();
    await expectNoLoading();
    assert.ok(
      await page.evaluate(
        () => window.initialEmpty === document.querySelector('.wu-chat-empty-conversation'),
      ),
      'Loaded empty state stays mounted during refresh',
    );
    await finishRefresh();
    assert.ok(
      await page.evaluate(
        () => window.initialEmpty === document.querySelector('.wu-chat-empty-conversation'),
      ),
    );
    syncFailure = true;
    await beginRefresh();
    await finishRefresh();
    await page
      .getByText('Could not refresh messages. Your conversation is still available.', {
        exact: true,
      })
      .waitFor();
    assert.ok(
      await page.evaluate(
        () => window.initialEmpty === document.querySelector('.wu-chat-empty-conversation'),
      ),
      'Background failure preserves empty state',
    );
    syncFailure = false;
    syncMessages = Array.from({ length: 30 }, (_, index) => ({
      id: 'sync-' + index,
      senderId: 'u2',
      content: 'Synchronized message ' + index,
      createdAt: new Date(Date.parse(stamp) + index * 60000).toISOString(),
    }));
    await beginRefresh();
    await finishRefresh();
    await page.waitForFunction(() => document.querySelectorAll('.wu-message').length === 30);
    await page.getByRole('button', { name: 'Load older messages', exact: true }).click();
    await page.waitForFunction(() => document.querySelectorAll('.wu-message').length === 60);
    await page.locator('.wu-messages').evaluate((list) => {
      list.scrollTop = 120;
      list.dispatchEvent(new Event('scroll'));
    });
    const scrollBefore = await page.locator('.wu-messages').evaluate((list) => list.scrollTop);
    await page.evaluate(() => {
      window.historyNode = document.querySelector('[data-message-id="older-0"]');
    });
    const newest = {
      id: 'sync-new',
      senderId: 'u2',
      content: 'New catch-up message',
      createdAt: new Date(Date.parse(stamp) + 31 * 60000).toISOString(),
    };
    syncMessages = [...syncMessages.slice(1), newest];
    await beginRefresh();
    await expectNoLoading();
    await finishRefresh();
    await page.waitForFunction(() => document.querySelectorAll('.wu-message').length === 61);
    assert.equal(
      await page.locator('[data-message-id="sync-new"]').count(),
      1,
      'ID merge avoids duplicates',
    );
    assert.ok(
      await page.evaluate(
        () => window.historyNode === document.querySelector('[data-message-id="older-0"]'),
      ),
      'Older history remains mounted',
    );
    assert.ok(
      Math.abs(
        (await page.locator('.wu-messages').evaluate((list) => list.scrollTop)) - scrollBefore,
      ) < 2,
      'Background append preserves reading position',
    );
    // A short newest page must not discard the older-page cursor or hasOlder flag.
    syncMessages = [newest];
    await beginRefresh();
    await finishRefresh();
    await page.getByRole('button', { name: 'Load older messages', exact: true }).click();
    await page
      .getByRole('button', { name: 'Load older messages', exact: true })
      .waitFor({ state: 'detached' });
    assert.equal(syncPages.at(-1), 3, 'Catch-up does not reset pagination to page two');
    syncFailure = true;
    await beginRefresh();
    await finishRefresh();
    await page
      .getByText('Could not refresh messages. Your conversation is still available.', {
        exact: true,
      })
      .waitFor();
    assert.equal(
      await page.locator('.wu-message').count(),
      61,
      'Background error preserves populated history',
    );
    syncFailure = false;
    await beginRefresh();
    await page.locator('.wu-chat-conversations .wu-conversation').nth(1).click();
    // Let the direct conversation's independent initial request complete too.
    syncHold = false;
    for (const release of syncReleases.splice(0)) release();
    await empty.waitFor();
    assert.equal(
      await page.locator('.wu-message').count(),
      0,
      'Late team response cannot enter direct conversation',
    );
    await page.locator('.wu-chat-conversations .wu-conversation').first().click();
    await page.waitForFunction(() => document.querySelectorAll('.wu-message').length === 61);
    await expectNoLoading();
    // Exercise the actual recovery interval without waiting 30 wall-clock seconds.
    syncHold = true;
    const polled = new Promise((resolve) => {
      syncStarted = resolve;
    });
    await page.clock.fastForward(30_100);
    await polled;
    await expectNoLoading();
    assert.equal(await page.locator('.wu-message').count(), 61, 'Polling is visually silent');
    syncHold = false;
    for (const release of syncReleases.splice(0)) release();
    await page.clock.resume();
    assert.deepEqual(errors, []);
    assert.deepEqual(unknown, []);
    console.log(
      'Chat synchronization passed: loaded empty state remains mounted, silent polling/visibility refresh, background errors/recovery, ID merging, retained history/pagination, scroll anchoring and late conversation responses.',
    );
    process.exit(0);
  }
  if (process.env.MEMBER_FRIENDSHIP_ONLY === '1') {
    await page.goto(root + 'team');
    await page.evaluate(() => {
      localStorage.setItem('devup.language', 'en');
      localStorage.setItem('devup.device-theme', 'light');
    });
    await page.reload();
    const drawer = page.locator('.wu-member-profile');
    async function openProfile(name) {
      if (await drawer.count()) {
        await page.keyboard.press('Escape');
        await drawer.waitFor({ state: 'detached' });
      }
      await page
        .locator('.wu-team-table .wu-member-profile-trigger')
        .filter({ hasText: name })
        .click();
      await drawer.waitFor();
    }
    await openProfile('Alex Morgan');
    assert.equal(
      await drawer.locator('.wu-member-profile-actions').count(),
      0,
      'No self friendship controls',
    );
    await openProfile('Maya Chen');
    friendshipMutationDelay = 500;
    await drawer.getByRole('button', { name: 'Add friend', exact: true }).click();
    assert.equal(
      await drawer.getByRole('button', { name: 'Message', exact: true }).isDisabled(),
      true,
      'Message cannot interrupt an in-flight mutation',
    );
    await drawer.getByRole('button', { name: 'Request sent', exact: true }).waitFor();
    friendshipMutationDelay = 0;
    await drawer.getByRole('button', { name: 'Request sent', exact: true }).click();
    await drawer
      .locator('.wu-member-profile-confirm')
      .getByRole('button', { name: 'Cancel request', exact: true })
      .click();
    await drawer.getByRole('button', { name: 'Add friend', exact: true }).waitFor();
    await openProfile('Noah Reed');
    await drawer.getByRole('button', { name: 'Accept', exact: true }).click();
    await drawer.getByRole('button', { name: 'Friends', exact: true }).waitFor();
    await drawer.getByRole('button', { name: 'Friends', exact: true }).click();
    await drawer
      .locator('.wu-member-profile-confirm')
      .getByRole('button', { name: 'Cancel', exact: true })
      .click();
    assert.equal(
      await drawer.locator('.wu-member-profile-confirm').count(),
      0,
      'Removal can be cancelled',
    );
    await drawer.getByRole('button', { name: 'Friends', exact: true }).click();
    await drawer
      .locator('.wu-member-profile-confirm')
      .getByRole('button', { name: 'Remove friend', exact: true })
      .click();
    await drawer.getByRole('button', { name: 'Add friend', exact: true }).waitFor();
    await openProfile('Iris Lee');
    await drawer.getByRole('button', { name: 'Decline', exact: true }).click();
    await drawer.getByRole('button', { name: 'Add friend', exact: true }).waitFor();
    await openProfile('Sam Patel');
    await drawer.getByRole('button', { name: 'Request sent', exact: true }).click();
    await drawer
      .locator('.wu-member-profile-confirm')
      .getByRole('button', { name: 'Cancel request', exact: true })
      .click();
    await drawer.getByRole('button', { name: 'Add friend', exact: true }).waitFor();
    await openProfile('Riley Jones');
    await drawer.getByRole('button', { name: 'Friends', exact: true }).waitFor();
    friendshipFailure = 'load';
    await openProfile('Maya Chen');
    await drawer
      .locator('p[role=alert]')
      .filter({ hasText: 'Could not load friendships.' })
      .waitFor();
    assert.equal(
      await drawer.getByRole('button', { name: 'Add friend', exact: true }).count(),
      0,
      'Unknown status is not treated as no friendship',
    );
    friendshipFailure = '';
    await drawer.getByRole('button', { name: 'Try again', exact: true }).click();
    await drawer.getByRole('button', { name: 'Add friend', exact: true }).waitFor();
    friendshipFailure = 'server';
    await drawer.getByRole('button', { name: 'Add friend', exact: true }).click();
    await drawer.locator('p[role=alert]').waitFor();
    await drawer.getByRole('button', { name: 'Add friend', exact: true }).click();
    await drawer.getByRole('button', { name: 'Request sent', exact: true }).waitFor();
    for (const language of ['en', 'fr', 'es']) {
      resetFriendships();
      await page.setViewportSize({ width: 375, height: 850 });
      await page.evaluate((language) => {
        localStorage.setItem('devup.language', language);
        localStorage.setItem('devup.device-theme', 'dark');
      }, language);
      await page.goto(root + 'team');
      await openProfile('Noah Reed');
      await drawer.locator('.wu-member-profile-actions button').nth(2).waitFor();
      assert.equal(
        await drawer.locator('.wu-member-profile-actions button').count(),
        3,
        'Message, accept and decline are available',
      );
      await drawer.evaluate((element) =>
        Promise.all(
          element
            .getAnimations({ subtree: true })
            .map((animation) => animation.finished.catch(() => {})),
        ),
      );
      const bounds = await drawer
        .locator('.wu-member-profile-actions')
        .evaluate((element) => ({ scroll: element.scrollWidth, width: element.clientWidth }));
      assert.ok(bounds.scroll <= bounds.width + 1, 'Actions wrap on mobile in each language');
      await page.screenshot({
        path: `/tmp/devup-migration-artifacts/member-friendship-${language}-mobile.png`,
      });
    }
    await page.setViewportSize({ width: 375, height: 480 });
    const scrolling = await drawer.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
      return { top: element.scrollTop, scrollbar: getComputedStyle(element).scrollbarWidth };
    });
    assert.equal(scrolling.scrollbar, 'none', 'Profile scrollbar is hidden');
    assert.ok(scrolling.top > 0, 'Short-screen profile remains scrollable');
    assert.deepEqual(errors, []);
    assert.deepEqual(unknown, []);
    console.log(
      'Member friendship actions passed: self suppression, request/cancel, accept/decline, friend/removal confirmation, pending protection, load/mutation failures and retry, mobile wrapping and three languages.',
    );
    process.exit(0);
  }
  if (process.env.MEMBER_PROFILE_ONLY === '1') {
    await page.goto(root + 'team');
    for (const language of ['en', 'fr', 'es']) {
      for (const [width, theme] of [
        [1440, 'light'],
        [375, 'dark'],
      ]) {
        await page.setViewportSize({ width, height: 900 });
        await page.evaluate(
          ({ language, theme }) => {
            localStorage.setItem('devup.language', language);
            localStorage.setItem('devup.device-theme', theme);
          },
          { language, theme },
        );
        await page.goto(root + 'team');
        const self = page
          .locator('.wu-team-table .wu-member-profile-trigger')
          .filter({ hasText: 'Alex Morgan' });
        await self.click();
        let drawer = page.locator('.wu-member-profile');
        await drawer.waitFor();
        assert.equal(
          await drawer.locator('.wu-button--primary').count(),
          0,
          'No message action for yourself',
        );
        await page.keyboard.press('Escape');
        await drawer.waitFor({ state: 'detached' });
        const other = page
          .locator('.wu-team-table .wu-member-profile-trigger')
          .filter({ hasText: 'Sarah Kim' });
        await other.click();
        drawer = page.locator('.wu-member-profile');
        await drawer.waitFor();
        assert.equal(await drawer.locator('h3').textContent(), 'Sarah Kim');
        assert.equal(await drawer.locator('dl > div').count(), 2);
        await drawer.evaluate((element) =>
          Promise.all(
            element
              .getAnimations({ subtree: true })
              .map((animation) => animation.finished.catch(() => {})),
          ),
        );
        const bounds = await drawer.boundingBox();
        assert.ok(bounds && bounds.x >= -1 && bounds.x + bounds.width <= width + 1);
        await page.screenshot({
          path: `/tmp/devup-migration-artifacts/member-profile-${language}-${theme}.png`,
        });
        await drawer.locator('.wu-button--primary').click();
        await page.waitForURL(/page=chat.*#dm-member-dm/);
        await drawer.waitFor({ state: 'detached' });
        await page.goto(root + 'chat');
        const author = page
          .locator('.wu-message-meta .wu-member-profile-trigger')
          .filter({ hasText: 'Sarah Kim' })
          .last();
        await author.click();
        await page.locator('.wu-member-profile h3').waitFor();
        assert.equal(await page.locator('.wu-member-profile h3').textContent(), 'Sarah Kim');
        await page.keyboard.press('Escape');
        await page.locator('.wu-member-profile').waitFor({ state: 'detached' });
      }
    }
    assert.deepEqual(errors, []);
    console.log(
      'Member profiles passed: Chat and Members, self/other profiles, direct-message navigation, keyboard dismissal, mobile, themes and three languages.',
    );
    process.exit(0);
  }
  if (process.env.MOBILE_LAYOUT_ONLY === '1') {
    const report = [];
    const pages = [
      'home',
      'projects',
      'backlog',
      'board',
      'github',
      'activity',
      'team',
      'chat',
      'files',
      'notes',
      'analytics',
      'settings',
    ];
    workspace.name = 'Studio North — International Design and Engineering Workspace';
    tasks[1].title =
      'Review the complete international design system and document implementation requirements';
    files[0].displayName = 'International-project-requirements-and-implementation-guidelines.pdf';
    async function inspect(view, width, theme, state = 'populated') {
      await page.goto(root + view);
      await page.locator('.wu-top-actions .wu-profile-trigger').waitFor();
      await page.waitForFunction(
        () =>
          document.querySelector('.wu-page') &&
          !document.querySelector('.wu-page .wu-loading-panel'),
      );
      await page.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
      );
      if (state === 'empty')
        await page.getByText('No repository connected', { exact: true }).waitFor();
      if (view === 'chat' && width === 375) {
        const message = page.locator('.wu-message').first();
        const reply = message.locator('.wu-chat-reply');
        await message.waitFor();
        assert.equal(await reply.isVisible(), false, 'Touch reply stays hidden initially');
        await message.dispatchEvent('pointerdown', {
          pointerType: 'touch',
          clientX: 100,
          clientY: 100,
        });
        await message.dispatchEvent('pointermove', {
          pointerType: 'touch',
          clientX: 100,
          clientY: 130,
        });
        await page.waitForTimeout(500);
        assert.equal(await reply.isVisible(), false, 'Scrolling cancels the hold');
        await message.dispatchEvent('pointerdown', {
          pointerType: 'touch',
          clientX: 100,
          clientY: 100,
        });
        await reply.waitFor({ state: 'visible' });
        await message.dispatchEvent('pointerup', { pointerType: 'touch' });
        assert.equal(await reply.getAttribute('aria-label'), 'Reply');
        const bubbleBox = await message.locator('.wu-message-bubble').boundingBox();
        const replyBox = await reply.boundingBox();
        assert.ok(bubbleBox && replyBox);
        assert.ok(replyBox.y < bubbleBox.y + bubbleBox.height, 'Reply stays beside the bubble');
        assert.ok(
          replyBox.x + replyBox.width <= bubbleBox.x + 1 ||
            replyBox.x >= bubbleBox.x + bubbleBox.width - 1,
          'Reply does not cover the bubble',
        );
        await page.screenshot({
          path: '/tmp/devup-migration-artifacts/chat-mobile-reply-beside.png',
        });

        await reply.click();
        assert.equal(await reply.isVisible(), false, 'Choosing reply dismisses the action');
      }

      const result = await page.evaluate(() => {
        const area = document.querySelector('.wu-page'),
          main = document.querySelector('.wu-main'),
          header = document.querySelector('.wu-topbar'),
          profile = document.querySelector('.wu-profile-trigger');
        const box = (el) => {
          const r = el.getBoundingClientRect();
          return {
            left: Math.round(r.left),
            right: Math.round(r.right),
            width: Math.round(r.width),
          };
        };
        const offenders = Array.from(area.querySelectorAll('*'))
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return (
              r.width > 0 &&
              r.right > area.getBoundingClientRect().right + 1 &&
              !el.closest('.wu-board-cards,.wu-board-column,.wu-table-scroll,.wu-chat-message-list')
            );
          })
          .slice(0, 10)
          .map((el) => ({ tag: el.tagName, class: el.className, ...box(el) }));
        return {
          viewport: innerWidth,
          document: document.documentElement.scrollWidth,
          page: { ...box(area), client: area.clientWidth, scroll: area.scrollWidth },
          main: box(main),
          header: box(header),
          profile: box(profile),
          offenders,
        };
      });
      const failed =
        result.document > width + 1 ||
        result.main.right > width + 1 ||
        result.header.right > width + 1 ||
        result.profile.right > width - 3 ||
        result.page.scroll > result.page.client + 1;
      report.push({ view, width, theme, state, failed, ...result });
      if (failed || state === 'empty')
        await page.screenshot({
          path: `/tmp/devup-migration-artifacts/mobile-${view}-${width}-${theme}-${state}.png`,
        });
    }
    await page.goto(root + 'home');
    for (const [width, theme] of [
      [320, 'light'],
      [375, 'light'],
      [390, 'light'],
      [768, 'light'],
      [390, 'dark'],
    ]) {
      await page.setViewportSize({ width, height: 844 });
      await page.evaluate((theme) => localStorage.setItem('devup.device-theme', theme), theme);
      mobileEmptyGithub = false;
      for (const view of pages) await inspect(view, width, theme);
      mobileEmptyGithub = true;
      await inspect('github', width, theme, 'empty');
    }
    await fs.writeFile('/tmp/devup-mobile-layout-report.json', JSON.stringify(report, null, 2));
    console.log(
      JSON.stringify(
        report.filter((row) => row.failed),
        null,
        2,
      ),
    );
    if (!process.env.MOBILE_LAYOUT_AUDIT)
      assert.equal(
        report.filter((row) => row.failed).length,
        0,
        'Mobile shell/header/page overflow',
      );
    assert.deepEqual(errors, []);
    console.log(
      `Mobile layout checked ${report.length} populated/empty page/theme/viewport combinations.`,
    );
    process.exit(0);
  }
  if (process.env.BACKLOG_PICKER_ONLY === '1') {
    tasks.push(
      {
        ...tasks[0],
        id: 'backlog-blocked',
        taskKey: 'TASK-99',
        title: 'Blocked audio transitions',
        isBlocked: true,
        blockedReason: 'Waiting for review',
      },
      {
        ...tasks[0],
        id: 'backlog-long',
        taskKey: 'TASK-100',
        title:
          'Organize the asset library folders and document the complete production workflow for every team member',
      },
    );
    const copy = {
      en: { open: 'Add task from backlog', add: 'Add to board', empty: 'No matching tasks' },
      fr: {
        open: 'Ajouter une tâche du backlog',
        add: 'Ajouter au tableau',
        empty: 'Aucune tâche correspondante',
      },
      es: {
        open: 'Añadir una tarea pendiente',
        add: 'Añadir al tablero',
        empty: 'No hay tareas coincidentes',
      },
    };
    await page.goto(root + 'board');
    for (const language of ['en', 'fr', 'es'])
      for (const [theme, width] of [
        ['light', 1440],
        ['dark', 390],
      ]) {
        await page.setViewportSize({ width, height: 900 });
        await page.evaluate(
          ({ language, theme }) => {
            localStorage.setItem('devup.language', language);
            localStorage.setItem('devup.device-theme', theme);
          },
          { language, theme },
        );
        await page.goto(root + 'board');
        await page.getByRole('button', { name: copy[language].open, exact: true }).click();
        const form = page.locator('.wu-backlog-picker');
        await form.waitFor();
        assert.equal(
          await form.getByRole('combobox').count(),
          0,
          'One search list replaces duplicate dropdown',
        );
        const search = form.getByRole('searchbox');
        const add = form.getByRole('button', { name: copy[language].add, exact: true });
        const before = writes.filter((w) => w.path.endsWith('/transition')).length;
        await form.getByRole('radio').first().focus();
        await page.keyboard.press('ArrowDown');
        assert(
          await form.getByRole('radio', { name: /TASK-99/ }).isChecked(),
          'Native radio keyboard selection',
        );
        assert(await add.isDisabled(), 'Blocked tasks cannot be submitted');
        await form.locator('#backlog-blocked-hint').waitFor();
        assert.equal(writes.filter((w) => w.path.endsWith('/transition')).length, before);
        await search.fill('does-not-exist');
        await form.getByText(copy[language].empty, { exact: true }).waitFor();
        assert(await add.isDisabled());
        await search.fill('TASK-100');
        assert.equal(await form.getByRole('radio').count(), 1);
        await form.getByRole('radio').check();
        assert(await add.isEnabled());
        const content = form.locator('.wu-backlog-picker-content');
        const idBox = await content.locator(':scope > small').boundingBox();
        const titleBox = await content.locator(':scope > strong').boundingBox();
        assert(idBox.y + idBox.height <= titleBox.y, 'ID appears on its own line above title');
        assert.equal(
          await form.evaluate((el) => el.scrollWidth > el.clientWidth),
          false,
          'Long title does not overflow',
        );
        await page.screenshot({
          path: `/tmp/devup-migration-artifacts/backlog-picker-${language}-${theme}.png`,
        });
        await add.click();
        await form.waitFor({ state: 'hidden' });
        const move = writes.filter((w) => w.path.endsWith('/transition')).at(-1);
        assert.equal(move.path, 'tasks/backlog-long/transition');
        assert.deepEqual(move.body, { toStatus: 'TODO' });
      }
    assert.deepEqual(errors, []);
    assert.deepEqual(unknown, []);
    console.log(
      'Backlog picker passed: search by ID, empty state, native radio keyboard selection, blocked restriction, title/ID separation, long-title wrapping, existing transition DTO, EN/FR/ES and light desktop/dark mobile.',
    );
    process.exit(0);
  }
  if (process.env.SEPARATORS_ONLY === '1') {
    async function verifyTables() {
      const tables = page.locator('.workspace-app table');
      for (const table of await tables.all()) {
        if (!(await table.isVisible())) continue;
        const rows = await table.locator('tbody > tr').evaluateAll((rows) =>
          rows.map((row) => ({
            display: getComputedStyle(row).display,
            top: getComputedStyle(row).borderTopWidth,
            bottom: getComputedStyle(row).borderBottomWidth,
            cells: [...row.children].map((cell) => ({
              top: getComputedStyle(cell).borderTopWidth,
              bottom: getComputedStyle(cell).borderBottomWidth,
            })),
          })),
        );
        assert.ok(rows.length > 0, 'Populated table fixture');
        rows.forEach((row, index) => {
          assert.equal(row.bottom, '0px', 'No trailing row border');
          assert.ok(
            row.cells.every((cell) => cell.bottom === '0px'),
            'No trailing cell borders',
          );
          if (row.display === 'grid' || row.display === 'block') {
            assert.equal(
              row.top,
              index === 0 ? '0px' : '1px',
              'Stacked rows separate only from their previous sibling',
            );
            assert.ok(
              row.cells.every((cell) => cell.top === '0px'),
              'No dividers between fields inside a stacked row',
            );
          } else {
            assert.equal(row.top, '0px');
            assert.ok(
              row.cells.every((cell) => cell.top === (index === 0 ? '0px' : '1px')),
              'Native cells separate body rows exactly once',
            );
          }
        });
      }
    }
    async function verifyList(selector) {
      const edges = await page.locator(selector).evaluateAll((items) =>
        items.map((item) => ({
          top: getComputedStyle(item).borderTopWidth,
          bottom: getComputedStyle(item).borderBottomWidth,
        })),
      );
      assert.ok(edges.length > 0, selector + ' has records');
      edges.forEach((edge, index) => {
        assert.equal(edge.top, index === 0 ? '0px' : '1px', selector + ' only between records');
        assert.equal(edge.bottom, '0px', selector + ' has no trailing rule');
      });
    }
    for (const theme of ['light', 'dark'])
      for (const width of [1440, 390, 320]) {
        profile.theme = theme;
        await page.setViewportSize({ width, height: 950 });
        teamInvitationItems = [{ ...invitationSeed[0] }];
        await page.goto(root + 'team');
        await page.locator('.wu-invitation-list li').waitFor();
        await verifyList('.wu-invitation-list > li');
        await verifyTables();
        assert.equal(await page.getByText('DevUP user', { exact: true }).count(), 0);
        assert.equal(
          await page
            .locator('.wu-invitation-list')
            .getByText('Workspace invitation', { exact: true })
            .count(),
          1,
        );
        assert.equal(
          await page.locator('.wu-invitation-list .wu-invitation-actions button').count(),
          0,
        );
        await page.screenshot({
          path: `/tmp/devup-migration-artifacts/invitation-single-${theme}-${width}.png`,
        });
        teamInvitationItems = invitationSeed.map((item) => ({ ...item }));
        await page.reload();
        await page.waitForFunction(
          () => document.querySelectorAll('.wu-invitation-list > li').length === 4,
        );
        await verifyList('.wu-invitation-list > li');
        assert.equal(
          await page.locator('.wu-invitation-actions > button').count(),
          2,
          'Only supported pending/expired actions are available',
        );
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
          false,
          'Long invitation identity does not overflow',
        );
        await page.screenshot({
          path: `/tmp/devup-migration-artifacts/invitation-list-${theme}-${width}.png`,
        });
        await page.getByRole('searchbox', { name: 'Search members', exact: true }).fill('Sarah');
        await verifyTables();
        assert.equal(await page.locator('.wu-team-table tbody tr').count(), 1);
        for (const name of ['files', 'backlog']) {
          await page.goto(root + name);
          await page.locator('table tbody tr').first().waitFor();
          await verifyTables();
        }
        await page.goto(root + 'github');
        await page.getByRole('tab', { name: 'Branches', exact: true }).click();
        await page.locator('.wu-gbranches__table tbody tr').first().waitFor();
        await verifyTables();
        await page.goto(root + 'analytics');
        await page.getByRole('button', { name: 'Data table', exact: true }).click();
        await page.locator('.wu-analytics-table tbody tr').first().waitFor();
        await verifyTables();
        await page.goto(root + 'home');
        await page.locator('.wu-home-task').first().waitFor();
        await verifyList('.wu-home-task-list > .wu-home-task');
        await page.goto(root + 'projects');
        await page.locator('.wu-project-card').first().click();
        await page.locator('.wu-project-task-list li').first().waitFor();
        await verifyList('.wu-project-task-list > li');
        assert.equal(
          await page
            .locator('.wu-project-task')
            .last()
            .evaluate((e) => getComputedStyle(e).borderBottomWidth),
          '0px',
        );
      }
    await page.setViewportSize({ width: 1440, height: 950 });
    await page.goto(root + 'team');
    const pending = page
      .locator('.wu-invitation-list li')
      .filter({ hasText: invitationSeed[1].invitedEmail });
    await pending.getByRole('button', { name: /Invitation actions/ }).click();
    await page.getByRole('button', { name: 'Revoke invitation', exact: true }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Revoke this invitation?' });
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.equal(
      teamInvitationItems[1].status,
      'PENDING',
      'Cancelling confirmation performs no write',
    );
    await pending.getByRole('button', { name: /Invitation actions/ }).click();
    await page.getByRole('button', { name: 'Revoke invitation', exact: true }).click();
    await dialog.getByRole('button', { name: 'Revoke invitation', exact: true }).click();
    await pending.getByText('Revoked', { exact: true }).waitFor();
    await verifyList('.wu-invitation-list > li');
    workspace.archivedAt = stamp;
    await page.reload();
    await page.locator('.wu-invitation-list li').first().waitFor();
    assert.equal(
      await page.locator('.wu-invitation-actions > button').count(),
      0,
      'Archived workspace exposes no invitation mutations',
    );
    workspace.archivedAt = null;
    assert.deepEqual(errors, []);
    assert.deepEqual(unknown, []);
    console.log(
      'Separators passed: single/multiple invitation rows, native/stacked Team, Files, Backlog, GitHub and Analytics tables, Home/project lists, long identities, both themes at three widths, revoke confirmation and archived read-only actions.',
    );
    process.exit(0);
  }
  if (process.env.NOTIFICATIONS_ONLY === '1') {
    for (const theme of ['light', 'dark'])
      for (const width of [1440, 390, 320]) {
        notificationItems = notificationSeed();
        notificationPreferences = { assignments: true, comments: true, status: true };
        profile.theme = theme;
        await page.setViewportSize({ width, height: width === 1440 ? 950 : 640 });
        await page.goto(root + 'files');
        await page.locator('.wu-files-table tbody tr').first().waitFor();
        const bell = page.locator('.wu-inbox-trigger'),
          inbox = page.locator('.wu-inbox'),
          rows = inbox.locator('.wu-inbox-row');
        const before = writes.length;
        await bell.hover();
        await inbox.waitFor({ state: 'visible' });
        assert.equal(writes.length, before, 'Hover opening never marks a notification read');
        await bell.click();
        await page.mouse.move(0, 400);
        await rows.first().waitFor();
        assert.equal(await rows.count(), 20, 'Show the complete first page rather than two cards');
        const bounds = await inbox.boundingBox();
        assert.ok(
          bounds.x >= 0 &&
            bounds.x + bounds.width <= width &&
            bounds.y + bounds.height <= (width === 1440 ? 950 : 640),
          'Inbox stays inside viewport',
        );
        const header = inbox.locator('.wu-inbox-header'),
          headerTop = (await header.boundingBox()).y;
        await inbox.locator('.wu-inbox-scroll').evaluate((e) => (e.scrollTop = e.scrollHeight));
        assert.equal(
          (await header.boundingBox()).y,
          headerTop,
          'Header stays fixed during list scrolling',
        );
        await inbox.getByRole('button', { name: 'Load more notifications', exact: true }).click();
        await page.waitForFunction(() => document.querySelectorAll('.wu-inbox-row').length === 25);
        await inbox.locator('.wu-inbox-scroll').evaluate((e) => (e.scrollTop = 0));
        await page.waitForTimeout(180);
        await page.screenshot({
          path: `/tmp/devup-migration-artifacts/notification-inbox-${theme}-${width}.png`,
        });
        await inbox.getByRole('button', { name: /^Unread/ }).click();
        await page.waitForFunction(() =>
          [...document.querySelectorAll('.wu-inbox-row')].every((e) => e.dataset.unread === 'true'),
        );
        const unreadBefore = notificationItems.filter((item) => !item.readAt).length;
        await rows.first().hover();
        await rows
          .first()
          .getByRole('button', { name: /^Mark as read:/ })
          .click();
        await page.waitForFunction(
          (count) => document.querySelectorAll('.wu-inbox-row').length === count,
          unreadBefore - 1,
        );
        await inbox.getByRole('button', { name: 'Mark all as read', exact: true }).click();
        await inbox.getByRole('heading', { name: 'You’re all caught up' }).waitFor();
        assert.equal(notificationItems.filter((item) => !item.readAt).length, 0);
        await inbox.getByRole('button', { name: 'All', exact: true }).click();
        await rows.first().waitFor();
        assert.equal(await inbox.locator('.wu-inbox-row[data-unread=true]').count(), 0);
        await inbox.getByRole('button', { name: 'Notification preferences', exact: true }).click();
        const preference = inbox.getByRole('checkbox', { name: 'Task assignments', exact: true });
        await preference.waitFor();
        await preference.click();
        await page.waitForFunction(() => !document.querySelector('.wu-inbox-preferences').disabled);
        assert.equal(notificationPreferences.assignments, false);
        await pickOption(
          page,
          inbox.getByRole('combobox', { name: 'Notification category', exact: true }),
          'invitations',
        );
        await page.waitForFunction(() => document.querySelectorAll('.wu-inbox-row').length === 2);
        await inbox.getByRole('button', { name: 'Notification preferences', exact: true }).click();
        await inbox.getByRole('button', { name: 'Decline', exact: true }).click();
        await inbox.getByText('Invitation declined', { exact: true }).waitFor();
        assert.equal(notificationItems[2].invitationStatus, 'REJECTED');
        await page.keyboard.press('Escape');
        await inbox.waitFor({ state: 'hidden' });
        assert.equal(
          await bell.evaluate((e) => e === document.activeElement),
          true,
          'Escape restores the bell focus',
        );
      }
    notificationItems = notificationSeed();
    profile.theme = 'dark';
    notificationFailure = true;
    await page.goto(root + 'files');
    await page.locator('.wu-files-table tbody tr').first().waitFor();
    await page.locator('.wu-inbox-trigger').click();
    const inbox = page.locator('.wu-inbox');
    await inbox.getByRole('alert').waitFor();
    await inbox.getByRole('button', { name: 'Dismiss notification', exact: true }).click();
    await inbox.getByRole('button', { name: 'Try again', exact: true }).click();
    await inbox.locator('.wu-inbox-row').first().waitFor();
    await inbox.getByRole('button', { name: 'Accept', exact: true }).click();
    await page.waitForURL('**/workspaces/' + wid);
    assert.equal(notificationItems[2].invitationStatus, 'ACCEPTED');
    notificationItems = notificationSeed();
    const touch = await browser.newContext({
      viewport: { width: 390, height: 640 },
      isMobile: true,
      hasTouch: true,
      ignoreHTTPSErrors: process.env.DEVUP_ALLOW_SELF_SIGNED === '1',
    });
    const mobile = await touch.newPage();
    mobile.on('pageerror', (error) => errors.push(error.message));
    await mobile.addInitScript(() =>
      sessionStorage.setItem('devup.access-token', 'test-contract-token'),
    );
    await mobile.route('**/api/**', apiFixture);
    await mobile.route('**/socket.io/**', (route) =>
      route.fulfill({
        body:
          route.request().method() === 'POST'
            ? 'ok'
            : '0' +
              JSON.stringify({
                sid: 'notification-touch',
                upgrades: [],
                pingInterval: 25000,
                pingTimeout: 20000,
              }),
        contentType: 'text/plain',
      }),
    );
    await mobile.goto(root + 'files');
    await mobile.locator('.wu-files-table tbody tr').first().waitFor();
    const touchBell = mobile.locator('.wu-inbox-trigger'),
      touchInbox = mobile.locator('.wu-inbox');
    await touchBell.hover();
    await mobile.waitForTimeout(250);
    assert.equal(await touchInbox.isVisible(), false, 'Touch devices do not hover-open the inbox');
    await touchBell.tap();
    await touchInbox.locator('.wu-inbox-row').first().waitFor();
    await touchInbox.getByRole('button', { name: /^Unread/ }).tap();
    const touchUnread = notificationItems.filter((item) => !item.readAt).length;
    await touchInbox
      .locator('.wu-inbox-row')
      .first()
      .getByRole('button', { name: /^Mark as read:/ })
      .tap();
    await mobile.waitForFunction(
      (count) => document.querySelectorAll('.wu-inbox-row').length === count,
      touchUnread - 1,
    );
    await mobile.touchscreen.tap(1, 500);
    await touchInbox.waitFor({ state: 'hidden' });
    await touch.close();
    assert.deepEqual(errors, []);
    assert.deepEqual(unknown, []);
    console.log(
      'Notifications passed: full list, pagination, fixed header/internal scroll, viewport containment, hover read safety, unread tabs, individual/all read writes, preferences, supported categories, invitation decline/accept/navigation, retry and Escape in both themes at desktop/mobile widths.',
    );
    process.exit(0);
  }
  if (process.env.I18N_PAGES_ONLY === '1') {
    const catalogModule = {};
    new Function(
      'exports',
      ts.transpileModule(
        await fs.readFile(new URL('../src/shared/i18n/ui-messages.ts', import.meta.url), 'utf8'),
        { compilerOptions: { module: ts.ModuleKind.CommonJS } },
      ).outputText,
    )(catalogModule);
    const userCopy = new Set([
      workspace.name,
      profile.username,
      ...members.map((person) => person.username),
      ...tasks.map((task) => task.title),
      ...notes.flatMap((note) => [note.title, note.content]),
    ]);

    await page.goto(root + 'home');
    const views = [
      'home',
      'projects',
      'backlog',
      'board',
      'chat',
      'files',
      'notes',
      'team',
      'analytics',
      'activity',
      'github',
      'settings',
    ];
    for (const language of ['fr', 'es', 'en']) {
      await page.evaluate((code) => localStorage.setItem('devup.language', code), language);
      for (const theme of ['light', 'dark']) {
        profile.theme = theme;
        for (const view of views) {
          await page.goto(root + view);
          await page.locator('.workspace-app').waitFor();
          await page.locator('#main').waitFor();
          await page.waitForTimeout(200);
          assert.equal(await page.locator('#main').getAttribute('lang'), language);
          assert.equal(
            await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
            false,
            `${language} ${view} overflow`,
          );
          assert.equal(
            await page.locator('td[data-label]:not([data-label-text])').count(),
            0,
            'Mobile table captions have localized display labels',
          );
          const text = await page.locator('#main').innerText();
          if (language !== 'en') {
            const leaks = text
              .split(/\n|\t/)
              .map((line) => line.trim())
              .filter(
                (line) =>
                  !userCopy.has(line) &&
                  Object.hasOwn(catalogModule.uiMessages, line) &&
                  catalogModule.uiMessages[line][language === 'fr' ? 0 : 1] !== line,
              );
            assert.deepEqual(leaks, [], `${language} ${view}: untranslated fixed UI labels`);
          }
          await fs.writeFile(
            `/tmp/devup-migration-artifacts/copy-${language}-${view}-${theme}.txt`,
            text,
          );
          await page.screenshot({
            path: `/tmp/devup-migration-artifacts/pages-${language}-${view}-${theme}.png`,
          });
        }
      }
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(unknown, []);
    console.log('All 12 workspace pages passed in three languages and both themes.');
    process.exit(0);
  }
  if (process.env.I18N_ONLY === '1') {
    const labels = {
      en: {
        files: 'Files',
        language: 'Language',
        search: 'Search tasks and pages',
        close: 'Close search',
      },
      es: {
        files: 'Archivos',
        language: 'Idioma',
        search: 'Buscar tareas y páginas',
        close: 'Cerrar búsqueda',
      },
      fr: {
        files: 'Fichiers',
        language: 'Langue',
        search: 'Rechercher des tâches et des pages',
        close: 'Fermer la recherche',
      },
    };
    for (const theme of ['light', 'dark']) {
      profile.theme = theme;
      for (const width of [1440, 390, 320]) {
        await page.setViewportSize({ width, height: 950 });
        await page.goto(root + 'files');
        await page.locator('.wu-files-table tbody tr').first().waitFor();
        for (const language of ['fr', 'es', 'en']) {
          const before = writes.length;
          await page.locator('.wu-profile-trigger').click();
          await pickOption(page, page.locator('.wu-profile-menu').getByRole('combobox'), language);
          await page.waitForFunction((code) => document.documentElement.lang === code, language);
          assert.equal(await page.locator('.workspace-app').getAttribute('dir'), 'ltr');
          assert.equal(await page.locator('h1').innerText(), labels[language].files);

          assert.equal(
            writes.length,
            before,
            'Language choice does not submit unsupported backend fields',
          );
          await page.keyboard.press('Escape');
          await page.mouse.move(Math.floor(width / 2), 450);
          if (width < 681) {
            await page.locator('.wu-mobile-nav-toggle').click();
            await page.locator('.wu-sidebar').waitFor({ state: 'visible' });
          }
          assert.equal(
            await page.locator('.wu-nav-item[aria-current=page]').innerText(),
            labels[language].files,
          );
          await page.locator('.wu-command-trigger').click();
          await page.getByRole('dialog').waitFor();
          await page.getByRole('button', { name: labels[language].close, exact: true }).click();
          if (width < 681) await page.locator('.wu-nav-item[aria-current=page]').click();
          assert.equal(
            await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
            false,
            'Localized shell has no horizontal overflow',
          );
          await page.screenshot({
            path: `/tmp/devup-migration-artifacts/i18n-${language}-${theme}-${width}.png`,
          });
          await page.reload();
          await page.locator('.wu-files-table tbody tr').first().waitFor();
          assert.equal(
            await page.locator('h1').innerText(),
            labels[language].files,
            'Language survives refresh',
          );
          assert.equal(
            await page.locator('#main').getAttribute('dir'),
            'ltr',
            'Untranslated feature content keeps its reading direction',
          );
        }
      }
    }
    await page.evaluate(() => localStorage.setItem('devup.language', 'ar'));
    await page.reload();
    await page.locator('.workspace-app').waitFor();
    assert.equal(await page.locator('.workspace-app').getAttribute('dir'), 'ltr');
    assert.equal(
      await page.evaluate(() => document.documentElement.lang),
      'en',
      'Removed language falls back safely',
    );
    assert.deepEqual(errors, []);
    assert.deepEqual(unknown, []);
    console.log(
      'Languages passed: English/French/Spanish shell, selection, reload persistence, search, desktop/mobile navigation, no overflow or backend writes, both themes.',
    );
    process.exit(0);
  }
  if (process.env.THEME_STARTUP_ONLY === '1') {
    for (const [saved, system] of [
      ['light', 'dark'],
      ['dark', 'light'],
      ['system', 'dark'],
    ]) {
      profile.theme = saved;
      await page.emulateMedia({ colorScheme: system });
      await page.goto(root + 'files');
      await page.waitForFunction(
        ({ uid, saved }) => sessionStorage.getItem('devup.account-theme:' + uid) === saved,
        { uid, saved },
      );
      const expected = saved === 'system' ? system : saved;
      let release;
      const gate = new Promise((resolve) => {
        release = resolve;
      });
      const holdProfile = async (route) => {
        await gate;
        await route.fallback();
      };
      await page.route('**/api/auth/profile', holdProfile);
      await page.route('**/api/workspaces/' + wid, holdProfile);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.locator('.wu-skeleton').first().waitFor();
      await page.locator('.workspace-app').waitFor();
      assert.equal(
        await page.locator('.workspace-app').getAttribute('data-theme'),
        expected,
        'Loading shell uses confirmed account theme before profile arrives',
      );
      await page.screenshot({ path: `/tmp/devup-migration-artifacts/theme-startup-${saved}.png` });
      release();
      await page.unroute('**/api/auth/profile', holdProfile);
      await page.unroute('**/api/workspaces/' + wid, holdProfile);
      await page.locator('.wu-files-table tbody tr').first().waitFor();
      assert.equal(await page.locator('.workspace-app').getAttribute('data-theme'), expected);
    }
    assert.deepEqual(errors, []);
    console.log(
      'Theme startup passed: delayed profile responses preserve explicit light/dark preferences and system mode.',
    );
    process.exit(0);
  }
  if (process.env.THEME_CASCADE_ONLY === '1') {
    for (const theme of ['light', 'dark']) {
      profile.theme = theme;
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 950 });
        await page.goto(root + 'files');
        await page.locator('.wu-files-table tbody tr').first().waitFor();
        await page.mouse.move(0, 400);
        await page.waitForTimeout(220); // Let theme and navigation transitions settle.
        const appearance = await page.locator('.workspace-app').evaluate((app) => {
          const tokens = getComputedStyle(app);
          const probe = document.createElement('span');
          app.append(probe);
          const color = (name) => {
            probe.style.color = tokens.getPropertyValue(name);
            return getComputedStyle(probe).color;
          };
          probe.style.backgroundImage =
            'linear-gradient(135deg, var(--wu-primary-start), var(--wu-primary-end))';
          const gradient = getComputedStyle(probe).backgroundImage;
          const result = {
            expectedGradient: gradient,
            primaryGradient: getComputedStyle(app.querySelector('.wu-button--primary'))
              .backgroundImage,
            surface: color('--wu-surface'),
            panel: getComputedStyle(app.querySelector('.wu-panel')).backgroundColor,
            canvas: color('--wu-canvas'),
            topbar: getComputedStyle(app.querySelector('.wu-topbar')).backgroundColor,
            sidebar: getComputedStyle(app.querySelector('.wu-sidebar')).backgroundColor,
            selectedNavigation: getComputedStyle(app.querySelector('.wu-nav-item.is-active')).color,
          };
          probe.remove();
          return result;
        });
        assert.equal(
          appearance.primaryGradient,
          appearance.expectedGradient,
          `${theme}: approved primary gradient wins over older rules`,
        );
        assert.equal(appearance.panel, appearance.surface, `${theme}: cards use the theme surface`);
        if (theme === 'dark') {
          assert.equal(appearance.topbar, appearance.canvas, 'Dark header uses the canvas layer');
          assert.equal(
            appearance.sidebar,
            'rgb(23, 24, 32)',
            'Dark sidebar keeps its approved mesh base',
          );
          assert.equal(
            appearance.selectedNavigation,
            'rgb(226, 214, 255)',
            'Dark selection keeps its violet highlight',
          );
        }
        await page.screenshot({
          path: `/tmp/devup-migration-artifacts/theme-cascade-${theme}-${width}.png`,
        });
      }
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(unknown, []);
    console.log(
      'Theme cascade passed: approved primary gradients, card surfaces, dark header/sidebar/selection, both themes and desktop/mobile.',
    );
    process.exit(0);
  }
  if (process.env.MOTION_ONLY === '1') {
    for (const theme of ['light', 'dark']) {
      profile.theme = theme;
      await page.setViewportSize({ width: 1440, height: 950 });
      await page.goto(root + 'files');
      await page.reload();
      const field = page.getByRole('searchbox', { name: 'Search files', exact: true });
      await field.waitFor();
      await field.focus();
      await page.mouse.move(0, 400);
      const trigger = page.getByRole('button', {
          name: 'Account menu for Alex Morgan',
          exact: true,
        }),
        menu = page.locator('#wu-profile-menu');
      await trigger.hover();
      await page.waitForTimeout(80);
      assert.equal(await menu.isVisible(), false, 'Brief hover does not open menu');
      await page.mouse.move(0, 400);
      await page.waitForTimeout(250);
      assert.equal(await menu.isVisible(), false, 'Passing pointer does not open menu');
      await trigger.hover();
      await menu.waitFor({ state: 'visible' });
      assert.equal(
        await field.evaluate((e) => e === document.activeElement),
        true,
        'Hover does not steal keyboard focus',
      );
      await menu.evaluate((e) =>
        Promise.all(e.getAnimations().map((animation) => animation.finished)),
      );
      const a = await trigger.boundingBox(),
        b = await menu.boundingBox();
      await page.mouse.move(a.x + a.width / 2, a.y + a.height + 2);
      await page.waitForTimeout(100);
      await page.mouse.move(b.x + b.width / 2, b.y + 12);
      await page.waitForTimeout(260);
      assert.equal(await menu.isVisible(), true, 'Pointer can cross gap into menu');
      await page.screenshot({ path: `/tmp/devup-migration-artifacts/profile-hover-${theme}.png` });
      await page.mouse.move(0, 400);
      await menu.waitFor({ state: 'hidden' });
      await trigger.hover();
      await menu.waitFor({ state: 'visible' });
      await trigger.click();
      await page.mouse.move(0, 400);
      await page.waitForTimeout(300);
      assert.equal(await menu.isVisible(), true, 'Click pins hover-opened menu');
      await page.mouse.click(0, 400);
      await menu.waitFor({ state: 'hidden' });
      await trigger.focus();
      await trigger.press('ArrowDown');
      await menu.waitFor({ state: 'visible' });
      assert.equal(
        await menu
          .getByRole('button', { name: 'Personal settings', exact: true })
          .evaluate((e) => e === document.activeElement),
        true,
      );
      await page.keyboard.press('Escape');
      await menu.waitFor({ state: 'hidden' });
      assert.equal(
        await trigger.evaluate((e) => e === document.activeElement),
        true,
        'Escape restores focus',
      );
      await page.mouse.click(0, 400);
      await trigger.hover();
      await menu.waitFor({ state: 'visible' });
      const themeSummary = menu.locator('summary'),
        details = menu.locator('details');
      await themeSummary.hover();
      await page.waitForTimeout(80);
      assert.equal(await details.evaluate((e) => e.open), false);
      await page.waitForTimeout(180);
      assert.equal(await details.evaluate((e) => e.open), true, 'Theme opens with hover intent');
      await themeSummary.click();
      await menu.locator('input:checked').focus();
      await page.keyboard.press('Escape');
      assert.equal(await details.evaluate((e) => e.open), false);
      assert.equal(await menu.isVisible(), true, 'Theme Escape preserves profile');
      await page.keyboard.press('Escape');
      await menu.waitFor({ state: 'hidden' });
      await field.focus();
      for (const [button, panel] of [
        [page.locator('.wu-inbox-trigger'), page.locator('.wu-inbox')],
        [page.locator('.wu-workspace-switcher'), page.locator('.wu-workspace-popover')],
      ]) {
        await button.hover();
        await panel.waitFor({ state: 'visible' });
        assert.equal(
          await field.evaluate((e) => e === document.activeElement),
          true,
          'Hover preserves focus',
        );
        await button.click();
        await page.mouse.move(0, 400);
        await page.waitForTimeout(300);
        assert.equal(await panel.isVisible(), true, 'Click pins menu');
        await page.mouse.click(0, 400);
        await panel.waitFor({ state: 'hidden' });
        await button.focus();
        await button.press('ArrowDown');
        await panel.waitFor({ state: 'visible' });
        await page.keyboard.press('Escape');
        await panel.waitFor({ state: 'hidden' });
        await field.focus();
      }
      const action = page.getByRole('button', { name: 'Actions for Design.pdf', exact: true });
      await action.click();
      await page.locator('.wu-action-menu:popover-open').waitFor();
      await trigger.hover();
      await page.waitForTimeout(300);
      assert.equal(await menu.isVisible(), false, 'Hover does not replace another open menu');
      await page.keyboard.press('Escape');
      await page.mouse.move(0, 400);
    }
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const trigger = page.getByRole('button', { name: 'Account menu for Alex Morgan', exact: true });
    await trigger.hover();
    await page.locator('#wu-profile-menu').waitFor({ state: 'visible' });
    assert.equal(
      await page.locator('#wu-profile-menu').evaluate((e) => getComputedStyle(e).animationName),
      'none',
    );
    assert.equal(await trigger.evaluate((e) => getComputedStyle(e).transitionDuration), '0s');
    await page.mouse.click(0, 400);
    const touch = await browser.newContext({
      viewport: { width: 390, height: 850 },
      isMobile: true,
      hasTouch: true,
    });
    const mobile = await touch.newPage();
    mobile.on('pageerror', (error) => errors.push(error.message));
    await mobile.addInitScript(() =>
      sessionStorage.setItem('devup.access-token', 'test-contract-token'),
    );
    await mobile.route('**/api/**', apiFixture);
    await mobile.route('**/socket.io/**', (route) =>
      route.fulfill({
        body:
          route.request().method() === 'POST'
            ? 'ok'
            : '0' +
              JSON.stringify({
                sid: 'touch',
                upgrades: [],
                pingInterval: 25000,
                pingTimeout: 20000,
              }),
        contentType: 'text/plain',
      }),
    );
    await mobile.goto(root + 'files');
    const touchTrigger = mobile.getByRole('button', {
      name: 'Account menu for Alex Morgan',
      exact: true,
    });
    await touchTrigger.waitFor();
    await touchTrigger.hover();
    await mobile.waitForTimeout(300);
    assert.equal(
      await mobile.locator('#wu-profile-menu').isVisible(),
      false,
      'Touch layout does not hover-open',
    );
    await touchTrigger.tap();
    await mobile.locator('#wu-profile-menu').waitFor({ state: 'visible' });
    await mobile.screenshot({ path: '/tmp/devup-migration-artifacts/profile-touch.png' });
    await mobile.touchscreen.tap(5, 450);
    await mobile.locator('#wu-profile-menu').waitFor({ state: 'hidden' });
    await touch.close();
    assert.deepEqual(errors, []);
    assert.deepEqual(unknown, []);
    console.log(
      'Motion passed: hover delay, gap tolerance, focus preservation, click pin/outside dismissal, keyboard/Escape, other-menu protection, reduced motion and real touch context.',
    );
    process.exit(0);
  }
  if (process.env.TASK_PREVIEW_ONLY === '1') {
    let commentItems = [
      { id: 'comment-1', authorId: uid, content: 'First update', createdAt: stamp },
    ];
    const mutations = [];
    await page.route('**/api/tasks/*/comments**', async (route) => {
      const request = route.request();
      const method = request.method();
      const id = new URL(request.url()).pathname.split('/comments/')[1];
      const body = request.postDataJSON();
      if (method !== 'GET') mutations.push({ method, body });
      if (method === 'POST')
        commentItems.push({
          id: 'comment-2',
          authorId: uid,
          content: body.content,
          createdAt: stamp,
        });
      if (method === 'PATCH')
        commentItems = commentItems.map((item) =>
          item.id === id ? { ...item, content: body.content } : item,
        );
      if (method === 'DELETE') commentItems = commentItems.filter((item) => item.id !== id);
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify(method === 'GET' ? commentItems : {}),
      });
    });
    for (const theme of ['light', 'dark']) {
      profile.theme = theme;
      await page.setViewportSize({ width: theme === 'dark' ? 390 : 1440, height: 900 });
      await page.goto(root + 'board');
      await page.locator('.wu-task-card').first().click();
      const inspector = page.locator('.wu-task-inspector');
      await inspector.waitFor();
      const column = inspector.getByRole('combobox', { name: 'Destination column', exact: true });
      assert.ok(
        !(await column.innerText()).includes('Choose a column'),
        'Shows the current column',
      );
      await column.click();
      const nextOption = page
        .locator('.wu-select-popup:popover-open [role=option]:not([aria-disabled=true])')
        .first();
      const nextLabel = await nextOption.innerText();
      await nextOption.click();
      assert.equal(
        await column.innerText(),
        nextLabel.trim(),
        'Keeps the chosen destination visible',
      );
      assert.ok(
        writes.some((write) => write.path.endsWith('/transition') && write.body.toStatus),
        'Uses the existing status transition API',
      );
      const comments = inspector.locator('.wu-task-comments');
      const composer = comments.getByRole('textbox', { name: 'Add a comment', exact: true });
      await comments.getByText('First update', { exact: true }).waitFor();
      await composer.fill('A new update');
      await comments.getByRole('button', { name: 'Post comment', exact: true }).click();
      await comments.getByText('A new update', { exact: true }).waitFor();
      await page.waitForFunction(
        () => document.querySelector('.wu-comment-form textarea')?.value === '',
      );
      assert.equal(await composer.inputValue(), '');
      const first = comments.locator('.wu-task-comment').first();
      await first.getByRole('button', { name: 'Edit comment', exact: true }).click();
      await first.getByRole('textbox', { name: 'Edit comment', exact: true }).fill('Edited update');
      await first.getByRole('button', { name: 'Save comment', exact: true }).click();
      await first.getByText('Edited update', { exact: true }).waitFor();
      await first.getByRole('button', { name: 'Edit comment', exact: true }).click();
      await first
        .getByRole('textbox', { name: 'Edit comment', exact: true })
        .fill('Cancelled update');
      await first.getByRole('button', { name: 'Cancel', exact: true }).click();
      await first.getByText('Edited update', { exact: true }).waitFor();
      const deletion = inspector.getByRole('button', { name: 'Delete task', exact: true });
      assert.ok((await deletion.getAttribute('class')).includes('wu-button--danger'));
      const dangerColor = await deletion.evaluate((node) => getComputedStyle(node).color);
      const channels = dangerColor.match(/[\d.]+/g)?.map(Number) ?? [];
      assert.ok(
        channels[0] > channels[1] + 20,
        'Delete action uses the danger color: ' + dangerColor,
      );
      await deletion.click();
      assert.ok(
        (
          await inspector
            .getByRole('button', { name: 'Confirm task deletion', exact: true })
            .getAttribute('class')
        ).includes('wu-button--danger'),
      );
      await inspector
        .getByRole('region', { name: 'Confirm deletion', exact: true })
        .getByRole('button', { name: 'Cancel', exact: true })
        .click();
      assert.equal(
        await inspector.evaluate((node) => node.scrollWidth > node.clientWidth + 1),
        false,
        'No mobile overflow',
      );
      await page.screenshot({ path: '/tmp/task-preview-' + theme + '.png' });
      commentItems = [
        { id: 'comment-1', authorId: uid, content: 'First update', createdAt: stamp },
      ];
    }
    assert.ok(
      mutations.some((item) => item.method === 'PATCH' && item.body.content === 'Edited update'),
    );
    assert.deepEqual(errors, []);
    assert.deepEqual(unknown, []);
    console.log(
      'Task preview passed: current/selected column, transition DTO, post/edit/cancel comments, destructive variants, mobile and both themes.',
    );
    process.exit(0);
  }
  if (process.env.NOTES_EDITOR_ONLY === '1') {
    notes[0].content = '*Italic preview*';
    for (const theme of ['light', 'dark']) {
      profile.theme = theme;
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(root + 'notes');
      await page.getByRole('button', { name: 'New note', exact: true }).click();
      const editor = page.getByRole('textbox', { name: 'Note content', exact: true });
      await editor.fill('Italic draft');
      await editor.press('Control+a');
      await page.getByRole('button', { name: 'Italic', exact: true }).click();
      await editor.locator('em').waitFor();
      assert.equal(
        await editor.locator('em').evaluate((node) => getComputedStyle(node).fontStyle),
        'italic',
      );
      await page.evaluate(() => document.fonts.load('italic 14px "Inter Variable"'));
      assert.ok(
        await page.evaluate(() =>
          Array.from(document.fonts).some(
            (font) =>
              font.family.includes('Inter') && font.style === 'italic' && font.status === 'loaded',
          ),
        ),
        'Real italic font is loaded',
      );
      await page.getByRole('button', { name: 'Close details', exact: true }).click();
      await page.getByRole('dialog').waitFor({ state: 'hidden' });
      assert.equal(
        writes.filter((write) => write.method === 'POST' && write.path.endsWith('/notes')).length,
        0,
        'Closing an unsaved note does not create it',
      );
      await page.getByRole('button', { name: 'Edit note: Planning notes', exact: true }).click();
      await page
        .getByRole('textbox', { name: 'Note content', exact: true })
        .fill('Uncommitted edit');
      await page.getByRole('button', { name: 'Close details', exact: true }).click();
      await page.getByRole('dialog').waitFor({ state: 'hidden' });
      await page.getByRole('button', { name: 'Planning notes', exact: true }).click();
      const preview = page.locator('.wu-note-rich-editor--reading');
      await preview.waitFor();
      assert.equal(
        await preview.evaluate((node) => getComputedStyle(node).backgroundColor),
        'rgba(0, 0, 0, 0)',
      );
      assert.equal(
        await preview
          .locator('.wu-note-prose')
          .evaluate((node) => getComputedStyle(node).backgroundColor),
        'rgba(0, 0, 0, 0)',
      );
      await page.mouse.click(20, 200);
      await page.getByRole('dialog').waitFor({ state: 'hidden' });
      await page.waitForFunction(() => !location.hash);
      assert.ok(!new URL(page.url()).hash, 'Backdrop dismissal clears the note URL');
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(unknown, []);
    await page.route('**/api/workspaces/*/notes', async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      await new Promise((resolve) => setTimeout(resolve, 500));
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ ...notes[0], id: 'late-note', title: 'Saving note' }),
      });
    });
    await page.getByRole('button', { name: 'New note', exact: true }).click();
    await page.getByRole('textbox', { name: 'Title', exact: true }).fill('Saving note');
    const saved = page.waitForResponse(
      (response) => response.request().method() === 'POST' && response.url().endsWith('/notes'),
    );
    await page.getByRole('button', { name: 'Create note', exact: true }).click();
    await page.getByRole('button', { name: 'Close details', exact: true }).click();
    await saved;
    await page.waitForFunction(() => !location.hash);
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    assert.equal(
      await page.getByRole('dialog').count(),
      0,
      'A late create response cannot reopen a closed drawer',
    );
    assert.deepEqual(errors, []);
    console.log(
      'Notes editor passed: real italics, new/edit dismissal, closing during save without reopening, transparent preview and backdrop dismissal in both themes.',
    );
    process.exit(0);
  }
  if (process.env.DROPDOWNS_ONLY === '1') {
    members.push(
      ...Array.from({ length: 18 }, (_, i) => ({
        userId: 'member-' + i,
        username: 'Casey Designer ' + String(i).padStart(2, '0'),
        isOwner: false,
        avatarUrl: null,
        joinedAt: stamp,
      })),
    );
    for (const theme of ['light', 'dark'])
      for (const width of [1440, 390]) {
        profile.theme = theme;
        await page.setViewportSize({ width, height: 700 });
        await page.goto(root + 'board');
        await page.reload();
        await page.getByRole('button', { name: 'Add task', exact: true }).click();
        const dialog = page.getByRole('dialog', { name: 'Create a task' });
        await dialog.waitFor();
        await page
          .getByRole('textbox', { name: 'Task title', exact: true })
          .fill(`Dropdown contract check ${theme} ${width}`);
        const assignee = dialog.getByRole('combobox', { name: 'Assignee', exact: true });
        await dialog
          .locator('select[name=assigneeId]')
          .evaluate((element) => (element.required = true));
        const beforeSubmit = writes.filter(
          (write) => write.path.endsWith('/tasks') && write.method === 'POST',
        ).length;
        await dialog.getByRole('button', { name: 'Create task', exact: true }).click();
        await dialog.getByRole('alert').filter({ hasText: 'Choose an option.' }).waitFor();
        assert.equal(
          writes.filter((write) => write.path.endsWith('/tasks') && write.method === 'POST').length,
          beforeSubmit,
          'Required select blocks incomplete submission',
        );
        await assignee.click();
        const search = page.getByRole('searchbox', { name: 'Search assignee', exact: true });
        await search.waitFor();
        await search.fill('no matching teammate');
        await page.getByText('No options found', { exact: true }).waitFor();
        await search.fill('Casey Designer 15');
        await search.press('ArrowDown');
        await search.press('Enter');
        assert.equal(await assignee.innerText(), 'Casey Designer 15');
        assert.equal(
          await assignee.evaluate((e) => e === document.activeElement),
          true,
          'Selection restores trigger focus',
        );
        await assignee.click();
        await search.press('Escape');
        assert.equal(
          await dialog.isVisible(),
          true,
          'Escape closes options without closing parent dialog',
        );
        assert.equal(await assignee.getAttribute('aria-expanded'), 'false');
        const priority = dialog.getByRole('combobox', { name: 'Priority', exact: true });
        const nativePriority = dialog.locator('select[name=priority]');
        assert.equal(
          await nativePriority.evaluate((element) => getComputedStyle(element).display),
          'none',
          'Native backing control cannot show a browser picker',
        );
        await priority.evaluate((element) => element.closest('label').click());
        await page
          .locator('.wu-select-popup:popover-open')
          .getByRole('option', { name: 'High', exact: true })
          .waitFor();
        assert.equal(
          await priority.getAttribute('aria-expanded'),
          'true',
          'Clicking the associated label opens the custom list',
        );
        await page
          .locator('.wu-select-popup:popover-open')
          .getByRole('option', { name: 'High', exact: true })
          .click();
        await page.evaluate(
          () =>
            new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
        );
        assert.equal(await priority.innerText(), 'High');
        assert.equal(
          await priority.getAttribute('aria-expanded'),
          'false',
          'Mouse selection collapses the dropdown',
        );
        assert.equal(
          await page.locator('.wu-select-popup:popover-open').count(),
          0,
          'Selection does not reopen the menu through its label',
        );
        await priority.click();
        await page
          .locator('.wu-select-popup:popover-open')
          .getByRole('option', { name: 'High', exact: true })
          .click();
        assert.equal(
          await priority.getAttribute('aria-expanded'),
          'false',
          'Selecting the current option also closes the menu',
        );

        await assignee.click();
        await search.press('Tab');
        assert.equal(
          await priority.evaluate((e) => document.activeElement === e),
          true,
          'Tab leaves the popup for the next form field',
        );
        await priority.focus();
        await priority.press('ArrowDown');
        await page.waitForFunction(
          () =>
            document
              .querySelector('.wu-workspace-form-modal button[role=combobox][aria-label=Priority]')
              ?.getAttribute('aria-expanded') === 'true',
        );
        await priority.press('End');
        await priority.press('Enter');
        await page.waitForFunction(() =>
          document
            .querySelector('.wu-workspace-form-modal button[role=combobox][aria-label=Priority]')
            ?.textContent?.includes('Urgent'),
        );
        assert.equal(await priority.innerText(), 'Urgent');
        const values = await dialog
          .locator('form')
          .evaluate((form) => Object.fromEntries(new FormData(form)));
        assert.equal(values.assigneeId, 'member-15');
        assert.equal(values.priority, 'URGENT');
        await priority.click();
        const popup = page.locator('.wu-select-popup:popover-open');
        const box = await popup.boundingBox();
        assert.ok(
          box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.y + box.height <= 700,
          'Dropdown stays inside viewport',
        );
        await page.screenshot({
          path: `/tmp/devup-migration-artifacts/dropdown-${theme}-${width}.png`,
        });
        await priority.press('Escape');
        await dialog.getByRole('button', { name: 'Create task', exact: true }).click();
        await dialog.waitFor({ state: 'hidden' });
        assert.equal(writes.at(-1).body.priority, 'URGENT');
        await page.goto(root + 'files');
        await page.getByRole('button', { name: 'Actions for Design.pdf', exact: true }).waitFor();
        const action = page.getByRole('button', { name: 'Actions for Design.pdf', exact: true });
        await action.focus();
        await action.press('ArrowDown');
        const menu = page.locator('.wu-action-menu:popover-open');
        await menu.waitFor();
        assert.equal(
          await menu
            .getByRole('button', { name: 'Delete file', exact: true })
            .evaluate((e) => e === document.activeElement),
          true,
        );
        await page.keyboard.press('ArrowDown');
        assert.equal(
          await menu
            .getByRole('button', { name: 'Delete file', exact: true })
            .evaluate((e) => e === document.activeElement),
          true,
        );
        assert.equal(
          await menu
            .getByRole('button', { name: 'Delete file', exact: true })
            .getAttribute('data-destructive'),
          'true',
        );
        await page.keyboard.press('Escape');
        assert.equal(await action.evaluate((e) => e === document.activeElement), true);
        await action.click();
        assert.equal(
          await menu.getByRole('button', { name: 'Rename file', exact: true }).count(),
          0,
        );
        await menu.getByRole('button', { name: 'Delete file', exact: true }).click();
        await page.getByRole('alertdialog').waitFor();
        await page.keyboard.press('Escape');
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
          false,
        );
      }
    await page.goto(root + 'notes');
    await page.getByRole('button', { name: 'New note', exact: true }).click();
    await page.getByRole('textbox', { name: 'Note content', exact: true }).waitFor();
    await page
      .getByRole('textbox', { name: 'Note content', exact: true })
      .fill('Formatting with custom menus');
    await pickOption(page, page.getByRole('combobox', { name: 'Text style', exact: true }), 'h2');
    await page.waitForFunction(() =>
      document.querySelector('[aria-label="Note content"]')?.contains(document.activeElement),
    );
    assert.equal(
      await page.locator('.wu-note-prose h2').count(),
      1,
      'Formatting selection preserves editor focus and command',
    );
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.deepEqual(errors, []);
    assert.deepEqual(unknown, []);
    console.log(
      'Dropdowns passed: searchable long lists/no results, keyboard selection, focus return, nested-dialog Escape, required validation, native FormData and API payloads, viewport containment, action navigation and destructive styling in both themes and mobile.',
    );
    process.exit(0);
  }
  if (process.env.ACTIVITY_POSITION_ONLY === '1') {
    let onlyPosition = false;
    await page.route('**/api/workspaces/*/activities**', async (route) => {
      const base = {
        actorUserId: uid,
        actorName: 'Alex Morgan',
        resourceType: 'task',
        resourceId: 't1',
        createdAt: new Date().toISOString(),
        resourceState: 'available',
      };
      const position = {
        ...base,
        id: 'position',
        actionType: 'TASK_UPDATED',
        metadata: { title: 'Position-only entry', changes: { position: 2 } },
      };
      const items = onlyPosition
        ? [position]
        : [
            {
              ...base,
              id: 'move',
              actionType: 'TASK_STATUS_CHANGED',
              metadata: { title: 'Moved task entry', fromStatus: 'TODO', toStatus: 'READY' },
            },
            position,
            {
              ...base,
              id: 'edit',
              actionType: 'TASK_UPDATED',
              metadata: { title: 'Task title edit', changes: { title: 'Changed title' } },
            },
            {
              ...base,
              id: 'mixed',
              actionType: 'TASK_UPDATED',
              metadata: {
                title: 'Mixed position and content edit',
                changes: { position: 3, description: 'Updated description' },
              },
            },
            {
              ...base,
              id: 'workspace',
              resourceType: 'workspace',
              resourceId: wid,
              actionType: 'WORKSPACE_UPDATED',
              metadata: { title: 'Actual workspace settings change' },
            },
          ];
      const response = new URL(route.request().url()).searchParams.has('limit')
        ? items
        : { items, hasNext: false };
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify(response) });
    });
    for (const theme of ['light', 'dark']) {
      profile.theme = theme;
      await page.goto(root + 'activity');
      await page.locator('.wu-event-row').first().waitFor();
      assert.equal(await page.locator('.wu-event-row').count(), 4);
      assert.equal(await page.getByText('Position-only entry', { exact: true }).count(), 0);
      assert.equal(
        await page
          .locator('.wu-event-copy > p')
          .filter({ hasText: /moved a task/i })
          .count(),
        1,
      );
      assert.equal(
        await page
          .locator('.wu-event-copy > p')
          .filter({ hasText: /updated a task/i })
          .count(),
        2,
      );
      assert.equal(
        await page
          .locator('.wu-event-copy > p')
          .filter({ hasText: /updated the workspace/i })
          .count(),
        1,
        'Real workspace changes remain',
      );
      await page.goto(root + 'home');
      await page
        .locator('.wu-home-activity')
        .getByText('Moved task entry', { exact: true })
        .waitFor();
      assert.equal(
        await page
          .locator('.wu-home-activity')
          .getByText('Position-only entry', { exact: true })
          .count(),
        0,
      );
    }
    onlyPosition = true;
    await page.goto(root + 'activity');
    await page.getByText('No activity in this view', { exact: true }).waitFor();
    assert.equal(await page.locator('.wu-event-row').count(), 0);
    assert.deepEqual(errors, []);
    assert.deepEqual(unknown, []);
    console.log(
      'Activity position filter passed: movement shown once, task edits and genuine workspace updates preserved, both feeds/themes, and filtered empty state.',
    );
    process.exit(0);
  }
  if (process.env.ACTIVITY_ONLY === '1') {
    for (const theme of ['light', 'dark'])
      for (const width of [1440, 390]) {
        profile.theme = theme;
        await page.setViewportSize({ width, height: 950 });
        await page.goto(root + 'activity');
        await page.reload();
        await page.locator('.wu-event-row').first().waitFor();
        assert.equal(await page.locator('.wu-event-row').count(), 4);
        const firstEvent = page.locator('.wu-event-row').first();
        const avatarBox = await firstEvent.locator('.wu-event-avatar').boundingBox(),
          copyBox = await firstEvent.locator('.wu-event-copy').boundingBox(),
          timeBox = await firstEvent.locator('.wu-event-time').boundingBox(),
          actionBox = await firstEvent.locator('.wu-event-action').boundingBox();
        assert.ok(avatarBox.x + avatarBox.width < copyBox.x, 'Avatar does not overlap event text');
        if (width === 390) {
          assert.ok(
            timeBox.y >= copyBox.y + copyBox.height - 1,
            'Mobile timestamp follows event content',
          );
          assert.ok(
            actionBox.y >= timeBox.y + timeBox.height - 1,
            'Mobile action follows timestamp',
          );
        }
        await page.getByRole('region', { name: 'Today', exact: true }).waitFor();
        await page.getByRole('region', { name: 'Yesterday', exact: true }).waitFor();
        assert.equal(await page.locator('.wu-event-transition .wu-pill').count(), 2);
        assert.equal(
          await page
            .getByRole('button', { name: 'Open task: Archived experiment', exact: true })
            .count(),
          0,
          'Deleted item is not actionable',
        );
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
          false,
        );
        await page.screenshot({
          path: `/tmp/devup-migration-artifacts/activity-refined-${theme}-${width}.png`,
        });
        await page.getByRole('button', { name: 'Next', exact: true }).click();
        await page.waitForFunction(() =>
          document.querySelector('.wu-activity-pagination')?.textContent?.includes('Page 2'),
        );
        await page.getByRole('button', { name: 'Previous', exact: true }).click();
        await page.getByRole('button', { name: 'Files', exact: true }).last().click();
        await page.locator('.wu-event-row').first().waitFor();
        assert.equal(await page.locator('.wu-event-row').count(), 2);
        assert.equal(activityRequests.at(-1).category, 'files');
        await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
        await pickOption(page, page.getByRole('combobox', { name: 'Actor', exact: true }), 'u2');
        await page.waitForFunction(() => document.querySelectorAll('.wu-event-row').length === 1);
        assert.equal(activityRequests.at(-1).actorUserId, 'u2');
        await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
      }
    await page.getByRole('button', { name: 'Audit trail', exact: true }).click();
    await page.getByText('restored the workspace', { exact: false }).waitFor();
    await page.getByRole('button', { name: 'Activity', exact: true }).last().click();
    await page.getByLabel('From', { exact: true }).fill('2026-11-26');
    await page.getByLabel('Through', { exact: true }).fill('2026-11-24');
    await page.getByRole('alert').filter({ hasText: 'Choose valid dates' }).waitFor();
    await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
    activityFixtureMode = 'empty';
    await page.reload();
    await page.getByRole('heading', { name: 'No activity in this view', exact: true }).waitFor();
    activityFixtureMode = 'error';
    await page.reload();
    await page.getByRole('alert').filter({ hasText: 'Could not load activity' }).waitFor();
    activityFixtureMode = 'populated';
    await page.getByRole('button', { name: 'Try again', exact: true }).click();
    await page.locator('.wu-event-row').first().waitFor();
    assert.deepEqual(errors, []);
    assert.deepEqual(unknown, []);
    console.log(
      'Activity passed: light/dark desktop/mobile timeline, day grouping, status transitions, deleted items, pagination, category/actor filters, audit scope, invalid date range, empty/error recovery.',
    );
    process.exit(0);
  }
  if (process.env.ANALYTICS_ONLY === '1') {
    for (const theme of ['light', 'dark'])
      for (const width of [1440, 390]) {
        profile.theme = theme;
        await page.setViewportSize({ width, height: 950 });
        await page.goto(root + 'analytics');
        await page.reload();
        await page.locator('.wu-analytics-chart').first().waitFor();
        assert.equal(await page.locator('.wu-analytics-bar').count(), 60);
        assert.equal(await page.locator('.wu-analytics-snapshot .wu-metric-card').count(), 3);
        await page.getByRole('heading', { name: 'Tasks by project', exact: true }).waitFor();
        await page.locator('.wu-snapshot-groups').first().waitFor();
        assert.equal(await page.locator('.wu-snapshot-donut').count(), 2);
        assert.equal(await page.locator('.wu-snapshot-card').count(), 5);
        assert.equal(await page.locator('.wu-snapshot-center strong').first().innerText(), '17%');
        assert.equal(await page.locator('.wu-snapshot-center strong').nth(1).innerText(), '5');
        const completed = page.getByRole('button', {
          name: 'Completed: 1 task · 17%',
          exact: true,
        });
        await completed.focus();
        await page.getByRole('tooltip').filter({ hasText: 'Completed' }).waitFor();
        await completed.press('Enter');
        await page.getByRole('dialog', { name: 'Completed', exact: true }).waitFor();
        assert.equal(await page.locator('.wu-analytics-task-list li').count(), 1);
        await page.keyboard.press('Escape');
        await page
          .getByRole('button', { name: 'Workspace experience: 6 tasks', exact: true })
          .click();
        await page.getByRole('dialog', { name: 'Workspace experience', exact: true }).waitFor();
        assert.equal(
          await page.locator('.wu-analytics-task-list li').count(),
          6,
          'Project includes backlog',
        );
        await page.keyboard.press('Escape');
        const workload = page.getByRole('heading', { name: 'Workload by member', exact: true });
        await workload.scrollIntoViewIfNeeded();
        await page.screenshot({
          path: `/tmp/devup-migration-artifacts/analytics-groups-${theme}-${width}.png`,
        });
        await page
          .getByRole('heading', { name: 'Current snapshot', exact: true })
          .scrollIntoViewIfNeeded();

        assert.equal(
          await page
            .locator('.wu-analytics-snapshot .wu-metric-card')
            .nth(1)
            .evaluate((e) => getComputedStyle(e).backgroundImage),
          'none',
        );
        if (width === 390)
          assert.equal(
            await page
              .locator('.wu-analytics-snapshot .wu-stat-grid')
              .evaluate((e) => getComputedStyle(e).gridTemplateColumns.split(' ').length),
            1,
            'Mobile summaries stack',
          );
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
          false,
        );
        await page.screenshot({
          path: `/tmp/devup-migration-artifacts/analytics-refined-${theme}-${width}.png`,
        });
        const point = page.locator('.wu-analytics-bar').first();
        await point.focus();
        await page.locator('.wu-analytics-grid').getByRole('tooltip').waitFor();
        await point.press('Enter');
        await page.getByRole('dialog').waitFor();
        await page.keyboard.press('Escape');
        await page.getByRole('button', { name: 'Data table', exact: true }).click();
        assert.equal(await page.locator('.wu-analytics-table tbody tr').count(), 30);
        await pickOption(
          page,
          page.getByRole('combobox', { name: 'Analytics period' }),
          'Last 7 days',
        );
        await page.waitForFunction(
          () => document.querySelectorAll('.wu-analytics-table tbody tr').length === 7,
        );
        await page.getByRole('button', { name: 'Charts', exact: true }).click();
        assert.equal(await page.locator('.wu-analytics-bar').count(), 14);
      }
    reportFixtureMode = 'empty';
    const savedTasks = tasks.splice(0);
    await page.reload();
    await page.getByRole('heading', { name: 'No tasks to show', exact: true }).first().waitFor();
    assert.equal(
      await page.locator('.wu-snapshot-donut').count(),
      0,
      'Empty charts do not render invalid rings',
    );
    assert.equal(await page.locator('.wu-snapshot-card').count(), 5);
    tasks.push(...savedTasks);
    reportFixtureMode = 'empty';
    await page.reload();
    await page
      .getByRole('heading', { name: 'Your progress will appear here', exact: true })
      .waitFor();
    reportFixtureMode = 'error';
    await page.reload();
    await page.getByRole('alert').filter({ hasText: 'Could not load the period report' }).waitFor();
    reportFixtureMode = 'populated';
    await page.getByRole('button', { name: 'Try again', exact: true }).click();
    await page.locator('.wu-analytics-chart').first().waitFor();
    assert.deepEqual(errors, []);
    assert.deepEqual(unknown, []);
    console.log(
      'Analytics passed: populated light/dark desktop/mobile reports, current snapshot, keyboard tooltip/drill-down, data table, 7/30-day filtering, empty and recoverable error states.',
    );
    process.exit(0);
  }
  if (process.env.COLORS_ONLY === '1') {
    for (const theme of ['light', 'dark'])
      for (const width of [1440, 390]) {
        profile.theme = theme;
        await page.setViewportSize({ width, height: 950 });
        for (const name of [
          'home',
          'board',
          'projects',
          'files',
          'notes',
          'team',
          'chat',
          'settings',
        ]) {
          await page.goto(root + name);
          await page.reload();
          await page.locator('.wu-page').waitFor();
          assert.equal(
            await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
            false,
            name + ' overflow',
          );
          const ratios = await page.locator('.workspace-app').evaluate((e) => {
            const style = getComputedStyle(e),
              canvas = document.createElement('canvas'),
              context = canvas.getContext('2d');
            canvas.width = canvas.height = 1;
            const lum = (color) => {
              context.clearRect(0, 0, 1, 1);
              context.fillStyle = color;
              context.fillRect(0, 0, 1, 1);
              const rgb = [...context.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => {
                v /= 255;
                return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
              });
              return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
            };
            const ratio = (a, b) => {
              const x = lum(a),
                y = lum(b);
              return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
            };
            const token = (name) => style.getPropertyValue(name).trim();
            return {
              ink: ratio(token('--wu-ink'), token('--wu-surface')),
              muted: ratio(token('--wu-muted'), token('--wu-surface')),
              buttonA: ratio('#fff', token('--wu-primary-start')),
              buttonB: ratio('#fff', token('--wu-primary-end')),
              layers:
                token('--wu-canvas') !== token('--wu-surface') &&
                token('--wu-surface') !== token('--wu-surface-soft'),
            };
          });
          assert.ok(ratios.ink >= 7, name + ' primary contrast');
          assert.ok(ratios.muted >= 4.5, name + ' secondary contrast');
          assert.ok(
            ratios.buttonA >= 4.5 && ratios.buttonB >= 4.5,
            name + ' primary button contrast',
          );
          assert.ok(ratios.layers);
          await page.screenshot({
            path: `/tmp/devup-migration-artifacts/colors-${name}-${theme}-${width}.png`,
          });
          if (name === 'board')
            assert.ok(
              await page.locator('.wu-board-column[data-status=inprogress]').count(),
              'Board has a semantic status color',
            );
          if (name === 'home')
            assert.ok(
              await page.locator('.wu-pill[data-status]').count(),
              'Task statuses share semantic color tokens',
            );
        }
      }
    assert.deepEqual(errors, []);
    assert.deepEqual(unknown, []);
    console.log(
      'Colors passed: 32 page/theme/viewport views, primary/secondary/button contrast, distinct surface layers, semantic status mapping, no horizontal overflow or browser errors.',
    );
    process.exit(0);
  }
  if (process.env.INPUTS_ONLY === '1') {
    const check = async (locator) => {
      await locator.focus();
      const styles = await locator.evaluate((e) => {
        const s = getComputedStyle(e);
        return { outline: s.outlineStyle, shadow: s.boxShadow, border: s.borderColor };
      });
      assert.equal(styles.outline, 'none', 'No stacked outline');
      assert.notEqual(styles.shadow, 'none', 'Field has one soft focus ring');
      return styles;
    };
    for (const theme of ['light', 'dark'])
      for (const width of [1440, 390]) {
        profile.theme = theme;
        await page.setViewportSize({ width, height: 850 });
        await page.goto(root + 'settings#profile');
        await page.reload();
        const username = page.getByRole('textbox', { name: 'Username', exact: true });
        await username.waitFor();
        await check(username);
        await username.evaluate((e) => e.setAttribute('aria-invalid', 'true'));
        const invalid = await check(username);
        assert.notEqual(
          invalid.border,
          await username.evaluate((e) =>
            getComputedStyle(e).getPropertyValue('--field-state-line'),
          ),
        );
        await username.evaluate((e) => e.removeAttribute('aria-invalid'));
        await page.goto(root + 'files');
        const search = page.getByRole('searchbox', { name: 'Search files', exact: true });
        await search.focus();
        const inner = await search.evaluate((e) => ({
          outline: getComputedStyle(e).outlineStyle,
          shadow: getComputedStyle(e).boxShadow,
        }));
        assert.equal(inner.outline, 'none');
        assert.equal(inner.shadow, 'none');
        const owner = page.locator('.wu-list-search');
        assert.equal(await owner.evaluate((e) => getComputedStyle(e).outlineStyle), 'none');
        assert.notEqual(await owner.evaluate((e) => getComputedStyle(e).boxShadow), 'none');
        await page.goto(root + 'chat');
        const input = page.getByRole('textbox', { name: 'Message', exact: true });
        await input.waitFor();
        await check(input);
        const send = page.getByRole('button', { name: 'Send message', exact: true });
        const a = await input.boundingBox(),
          b = await send.boundingBox();
        assert.ok(
          b.x - a.x - a.width >= 11 && b.x - a.x - a.width <= 13,
          'Send is separated by 12px',
        );
        assert.ok(Math.abs(a.y + a.height - b.y - b.height) <= 1, 'Send aligns with input bottom');
        assert.equal(
          await page.locator('.wu-chat-composer').evaluate((e) => getComputedStyle(e).boxShadow),
          'none',
        );
        assert.equal(
          await page.locator('.wu-chat-composer').evaluate((e) => getComputedStyle(e).outlineStyle),
          'none',
        );
        await input.fill('First line\nSecond line\nThird line');
        const grown = await input.boundingBox(),
          button = await send.boundingBox();
        assert.ok(grown.height > a.height, 'Composer grows');
        assert.ok(Math.abs(grown.y + grown.height - button.y - button.height) <= 1);
        await page.screenshot({
          path: `/tmp/devup-migration-artifacts/input-chat-${theme}-${width}.png`,
        });
        await input.fill('');
        assert.equal(await send.isDisabled(), true);
      }
    assert.deepEqual(errors, []);
    assert.deepEqual(unknown, []);
    console.log(
      'Inputs passed: regular/error focus, single-owner grouped search, separated composer spacing, growth and bottom alignment, disabled send, both themes and mobile.',
    );
    process.exit(0);
  }
  if (process.env.FORMS_ONLY === '1') {
    for (const theme of ['light', 'dark'])
      for (const width of [1440, 390]) {
        profile.theme = theme;
        await page.setViewportSize({ width, height: 950 });
        await page.goto(root + 'settings#profile');
        await page.reload();
        const input = page.getByRole('textbox', { name: 'Username', exact: true });
        await input.waitFor();
        await input.scrollIntoViewIfNeeded();
        const field = page.locator('.wu-field-group--action');
        const label = field.locator('label'),
          hint = page.locator('#settings-username-hint'),
          button = field.getByRole('button', { name: 'Save username', exact: true });
        const l = await label.boundingBox(),
          i = await input.boundingBox(),
          h = await hint.boundingBox(),
          b = await button.boundingBox();
        assert.ok(
          i.y - l.y - l.height >= 7 && i.y - l.y - l.height <= 9,
          'Label to input gap is 8px',
        );
        assert.ok(
          h.y - i.y - i.height >= 7 && h.y - i.y - i.height <= 9,
          'Helper stays 8px beneath input',
        );
        assert.equal(await input.getAttribute('aria-describedby'), 'settings-username-hint');
        if (width > 600) {
          assert.ok(Math.abs(b.height - i.height) <= 1, 'Inline action matches input height');
          assert.ok(b.x - i.x - i.width >= 11, 'Inline action has 12px gap');
        } else {
          assert.ok(b.y >= h.y + h.height + 11, 'Mobile action sits after helper with a clear gap');
          assert.ok(b.x + b.width <= width, 'Mobile action fits screen');
        }
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
          false,
        );
        await page.screenshot({
          path: `/tmp/devup-migration-artifacts/form-profile-${theme}-${width}.png`,
        });
      }
    await page.setViewportSize({ width: 1440, height: 950 });
    await page.goto(root + 'board');
    await page.getByRole('button', { name: 'Add task', exact: true }).click();
    await page.locator('.wu-workspace-form-modal').waitFor();
    assert.equal(
      await page
        .locator('.wu-workspace-form-modal .wu-field-label')
        .first()
        .evaluate((e) => getComputedStyle(e).rowGap),
      '8px',
    );
    await page.screenshot({ path: '/tmp/devup-migration-artifacts/form-create-task.png' });
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.deepEqual(errors, []);
    assert.deepEqual(unknown, []);
    console.log(
      'Forms passed: exact field/helper spacing, inline input/action height and gap, mobile helper/action ordering, helper association, theme views, overflow and task dialog field rhythm.',
    );
    process.exit(0);
  }
  if (process.env.TOAST_ONLY === '1') {
    const emit = (id, thread = 'team', senderId = 'u2') =>
      socketEvents.push(
        '42' +
          JSON.stringify([
            thread === 'team' ? 'workspace-message.created' : 'direct-message.created',
            {
              id,
              senderId,
              content: 'A new project update is ready for review.',
              createdAt: new Date().toISOString(),
              ...(thread === 'team' ? { workspaceId: wid } : { conversationId: thread }),
            },
          ]),
      );
    const toast = page.locator('.wu-notification-toast[data-kind=message]');
    await page.goto(root + 'home');
    await page.locator('.wu-page').waitFor();
    for (let i = 0; i < 50 && !joinedWorkspace; i++) await page.waitForTimeout(100);
    assert.ok(joinedWorkspace, 'Workspace message subscription stays active outside Chat');
    emit('self', 'team', uid);
    await page.waitForTimeout(350);
    assert.equal(await toast.count(), 0, 'Own messages stay quiet');
    emit('superseded-team');
    await toast.waitFor();
    emit('latest-direct', 'dm1');
    await page.waitForFunction(
      () =>
        document.querySelector('.wu-notification-toast')?.getAttribute('data-notice-id') ===
        'message-dm1',
    );
    assert.equal(await page.locator('.wu-notification-toast').count(), 1);
    const topBounds = await toast.boundingBox();
    assert.ok(topBounds.y >= 0 && topBounds.y <= 20, 'Popup sits at viewport top');
    assert.ok(
      Math.abs(topBounds.x + topBounds.width / 2 - page.viewportSize().width / 2) < 2,
      'Popup is centered',
    );
    assert.equal(
      await toast
        .locator('.wu-message-toast-progress')
        .evaluate((node) => getComputedStyle(node).animationDuration),
      '3s',
    );
    await toast.getByRole('button', { name: 'Dismiss notification', exact: true }).click();
    await page.waitForTimeout(150);
    assert.equal(await toast.count(), 0, 'Superseded popup does not reappear');
    emit('notice-1');
    await toast.waitFor();
    emit('notice-1');
    await page.waitForTimeout(250);
    assert.equal(
      await toast.getByText('2 messages', { exact: true }).count(),
      0,
      'Duplicate events do not increment the toast',
    );
    emit('notice-2');
    await toast.getByText('2 messages', { exact: true }).waitFor();
    assert.match(
      await toast
        .locator('.wu-message-toast-progress')
        .evaluate((e) => getComputedStyle(e).backgroundImage),
      /linear-gradient/,
    );
    await toast.hover();
    await page.waitForFunction(() => {
      const progress = document.querySelector('.wu-message-toast-progress');
      return progress && getComputedStyle(progress).animationPlayState === 'paused';
    });
    const before = await toast
      .locator('.wu-message-toast-progress')
      .evaluate((e) => getComputedStyle(e).transform);
    await page.waitForTimeout(6200);
    assert.equal(await toast.count(), 1, 'Hover pauses expiry');
    assert.equal(
      await toast
        .locator('.wu-message-toast-progress')
        .evaluate((e) => getComputedStyle(e).transform),
      before,
      'Hover pauses progress',
    );
    await toast.getByRole('button', { name: 'Dismiss notification' }).focus();
    await page.mouse.move(0, 0);
    await page.waitForTimeout(6200);
    assert.equal(await toast.count(), 1, 'Keyboard focus pauses expiry');
    emit('notice-3');
    await toast.getByText('3 messages', { exact: true }).waitFor();
    assert.ok(
      await toast
        .getByRole('button', { name: 'Dismiss notification', exact: true })
        .evaluate((el) => document.activeElement === el),
      'Burst update preserves keyboard focus',
    );
    await page.screenshot({ path: '/tmp/devup-migration-artifacts/message-toast-light.png' });
    await toast.getByRole('button', { name: 'Dismiss notification' }).click();
    assert.equal(await toast.count(), 0);
    emit('direct-1', 'dm1');
    await toast.waitFor();
    await toast.locator('.wu-message-toast-open').click();
    await page.waitForURL('**page=chat#dm-dm1');
    await page.locator('.wu-chat-thread').waitFor();
    emit('direct-2', 'dm1');
    await page.waitForTimeout(350);
    assert.equal(await toast.count(), 0, 'Active conversation stays quiet');
    emit('team-while-direct');
    await toast.waitFor();
    await page.mouse.move(0, 0);
    await toast.waitFor({ state: 'hidden', timeout: 7500 });
    for (const width of [1440, 390]) {
      profile.theme = 'dark';
      await page.setViewportSize({ width, height: 850 });
      await page.goto(root + 'home');
      await page.locator('.wu-page').waitFor();
      await page.waitForTimeout(400);
      emit('dark-' + width);
      await toast.waitFor();
      await toast.hover();
      const box = await toast.boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= width, 'Toast fits viewport');
      assert.ok(box.y >= 0 && box.y <= 20, 'Toast sits at the top of the viewport');
      await page.screenshot({
        path: `/tmp/devup-migration-artifacts/message-toast-dark-${width}.png`,
      });
      await toast.getByRole('button', { name: 'Dismiss notification' }).click();
    }
    await page.emulateMedia({ reducedMotion: 'reduce' });
    emit('reduced-motion');
    await toast.waitFor();
    assert.equal(
      await toast
        .locator('.wu-message-toast-progress')
        .evaluate((e) => getComputedStyle(e).animationName),
      'none',
    );
    await toast.getByRole('button', { name: 'Dismiss notification' }).click();
    assert.deepEqual(errors, []);
    assert.deepEqual(unknown, []);
    console.log(
      'Message toasts passed: real Socket.IO fixture events, outside-Chat subscription, own/active suppression, duplicate handling, burst grouping, hover/focus pause, automatic/manual dismissal, DM navigation, themes, mobile and reduced motion.',
    );
    process.exit(0);
  }
  if (process.env.CHAT_AVATARS === '1') {
    await page.setViewportSize({ width: 1440, height: 850 });
    for (let attempt = 0; attempt < 2; attempt++) {
      await page.goto(root + 'chat');
      const direct = page.locator('.wu-chat-conversations .wu-conversation').nth(1);
      await direct.locator('img').waitFor();
      assert.equal(await direct.locator('img').getAttribute('src'), '/devup.svg');
      await direct.click();
      await page.locator('.wu-chat-thread-head img').waitFor();
      assert.equal(
        await page.locator('.wu-chat-thread-head img').first().getAttribute('src'),
        '/devup.svg',
      );
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(unknown, []);
    console.log(
      'Chat avatar fallback passed: participant absent from active roster, other accessible workspace, conversation list/header, and reload.',
    );
    process.exit(0);
  }
  if (process.env.CHAT_ONLY === '1') {
    for (const theme of ['light', 'dark'])
      for (const width of [1440, 1100, 390]) {
        profile.theme = theme;
        await page.setViewportSize({ width, height: 850 });
        await page.goto(root + 'chat');
        await page.locator('.wu-message').first().waitFor();
        assert.ok(
          (await page.locator('.wu-message.is-grouped').count()) > 0,
          'Consecutive messages are grouped',
        );
        assert.equal(await page.locator('.wu-message').count(), 18);
        assert.equal(
          await page.locator('.wu-message-bubble > time[datetime]').count(),
          18,
          'Every message timestamp is inside its bubble',
        );
        assert.equal(
          await page.locator('.wu-message-meta time').count(),
          0,
          'No timestamps remain above the bubbles',
        );
        assert.match(
          await page
            .locator('.wu-message.is-own .wu-message-bubble')
            .first()
            .evaluate((e) => getComputedStyle(e).backgroundImage),
          /linear-gradient/,
          'Outgoing bubbles retain the subtle theme gradient',
        );
        assert.match(
          await page
            .locator('.wu-conversation-panel')
            .evaluate((e) => getComputedStyle(e).backgroundImage),
          /radial-gradient/,
          'Conversation list retains its top glow',
        );
        const dimensions = await page.evaluate(() => ({
          body: document.documentElement.scrollWidth,
          width: innerWidth,
          height: innerHeight,
          bottom: document.querySelector('.wu-chat-composer').getBoundingClientRect().bottom,
        }));
        assert.ok(dimensions.body <= dimensions.width, 'No page horizontal overflow');
        assert.ok(dimensions.bottom <= dimensions.height, 'Composer stays in viewport');
        await page.screenshot({
          path: `/tmp/devup-migration-artifacts/chat-${theme}-${width}.png`,
        });
        await page.getByRole('button', { name: 'Search loaded messages', exact: true }).click();
        await page
          .getByRole('searchbox', { name: 'Search this conversation' })
          .fill('Latest update');
        await page
          .locator('#chat-message-search')
          .getByRole('button', { name: 'Search', exact: true })
          .click();
        await page.locator('#chat-message-search article').waitFor();
        assert.equal(await page.locator('#chat-message-search article').count(), 1);
        await page.getByRole('button', { name: 'Search loaded messages', exact: true }).click();
        if (width === 1440) {
          await page.getByRole('button', { name: 'Show details', exact: true }).click();
          await page.locator('#chat-details').waitFor({ state: 'visible' });
          await page.getByRole('button', { name: 'Links', exact: true }).click();
          assert.equal(await page.locator('.wu-chat-link-row').count(), 1);
          await page.screenshot({
            path: `/tmp/devup-migration-artifacts/chat-details-${theme}.png`,
          });
          await page.getByRole('button', { name: 'Hide details', exact: true }).click();
        } else if (width === 1100) {
          await page
            .getByRole('button', { name: 'Show conversation details', exact: true })
            .click();
          await page.locator('.wu-chat-details-body .wu-chat-identity').waitFor();
          await page.keyboard.press('Escape');
        } else {
          await page.getByRole('button', { name: 'Show conversations', exact: true }).click();
          await page.getByRole('searchbox', { name: 'Search conversations' }).fill('Sarah');
          assert.equal(await page.locator('.wu-chat-conversations .wu-conversation').count(), 1);
          await page.getByRole('searchbox', { name: 'Search conversations' }).fill('');
          await page.locator('.wu-chat-conversations .wu-conversation').first().click();
        }
      }
    await page.setViewportSize({ width: 1440, height: 850 });
    await page.goto(root + 'chat');
    await page.locator('.wu-message').first().waitFor();
    const input = page.getByRole('textbox', { name: 'Message', exact: true });
    await input.fill('Draft persists');
    assert.match(
      await page
        .getByRole('button', { name: 'Send message', exact: true })
        .evaluate((e) => getComputedStyle(e).backgroundImage),
      /linear-gradient/,
      'Enabled Send button uses the signature finish',
    );
    await page.locator('.wu-chat-conversations .wu-conversation').nth(1).click();
    await input.fill('Direct draft');
    await page.locator('.wu-chat-conversations .wu-conversation').first().click();
    assert.equal(await input.inputValue(), 'Draft persists');
    await page.locator('.wu-message').last().hover();
    await page.locator('.wu-chat-reply').last().click();
    await input.fill('Reply fixture');
    await input.press('Enter');
    await page.getByText('Reply fixture', { exact: true }).waitFor();
    await page.waitForFunction(
      () => document.querySelector('textarea[aria-label=Message]')?.value === '',
    );
    assert.equal(await input.inputValue(), '');
    assert.equal(
      writes.filter((w) => w.path.endsWith('/messages') && w.method === 'POST').length,
      1,
    );
    for (const theme of ['light', 'dark']) {
      profile.theme = theme;
      await page.goto(root + 'chat');
      await page.locator('.wu-chat-conversations .wu-conversation').nth(1).click();
      await page.locator('.wu-chat-empty-conversation').waitFor();
      await page.screenshot({ path: `/tmp/devup-migration-artifacts/chat-empty-${theme}.png` });
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(unknown, []);
    console.log(
      'Chat passed: six theme/viewport views, grouping, overflow, anchored composer, header search, desktop and drawer details, safe link rows, mobile list search, per-thread drafts, reply send DTO and two empty states.',
    );
    process.exit(0);
  }
  if (process.env.TARGET_ONLY === '1') {
    notes.push(
      ...Array.from({ length: 104 }, (_, i) => ({
        id: 'note-batch-' + i,
        title: i === 103 ? 'Beyond first hundred notes' : `Notes ${String(i).padStart(3, '0')}`,
        content: 'Target-compatible note content',
        creatorId: uid,
        updatedAt: stamp,
        pinnedAt: null,
      })),
    );
    await page.goto(root + 'notes');
    await page.locator('.wu-note-gradient-card').first().waitFor();
    assert.equal(await page.locator('.wu-note-gradient-card').count(), 20);
    await page.getByRole('searchbox', { name: 'Search notes' }).fill('Beyond first hundred');
    await page.getByRole('button', { name: 'Beyond first hundred notes', exact: true }).waitFor();
    assert.equal(await page.locator('.wu-note-gradient-card').count(), 1);
    await page.goto(root + 'settings#profile');
    await page.getByRole('button', { name: 'Change avatar', exact: true }).click();
    await page.getByRole('button', { name: 'Use your own image' }).click();
    await page
      .locator('input[type=file]')
      .setInputFiles('public/illustrations/empty-states/geometric/light/tasks.webp');
    await page.getByRole('button', { name: 'Save avatar', exact: true }).click();
    await page.waitForFunction(() =>
      document
        .querySelector('.wu-avatar-large')
        ?.getAttribute('src')
        ?.startsWith('data:image/jpeg;base64,'),
    );
    assert.ok(profile.avatarUrl.startsWith('data:image/jpeg;base64,'));
    await page.goto(root + 'settings#appearance');
    await page.getByRole('button', { name: 'Use dark theme', exact: true }).click();
    await page.waitForFunction(
      () => document.querySelector('.workspace-app')?.getAttribute('data-theme') === 'dark',
    );
    assert.equal(profile.theme, 'dark');
    await page.goto(root + 'settings#security');
    await page.getByRole('button', { name: 'Enable 2FA', exact: true }).click();
    await page.locator('.otp-box').first().fill('123456');
    await page.getByRole('button', { name: 'Disable 2FA', exact: true }).waitFor();
    assert.equal(profile.isTwoFactorEnabled, true);
    await page.getByRole('button', { name: 'Disable 2FA', exact: true }).click();
    await page.getByRole('button', { name: 'Enable 2FA', exact: true }).waitFor();
    assert.equal(profile.isTwoFactorEnabled, false);
    assert.deepEqual(errors, []);
    assert.deepEqual(unknown, []);
    console.log(
      'Target features passed: strict Notes pagination, search beyond 100 notes, JPEG avatar compression/upload, persistent theme API, and enable/disable 2FA DTOs.',
    );
    process.exit(0);
  }
  if (process.env.UNIFIED_NOTIFICATIONS_ONLY === '1') {
    await verifyNotifications(page, {
      root,
      uid,
      profile,
      writes,
      reads: () => friendshipReads,
      setFailure: (value) => (friendshipFailure = value),
      setDelay: (value) => (friendshipMutationDelay = value),
      renew: (key) => {
        let row = friendRows.find((row) => row.otherUser.id === friendPeople[key].id);
        if (!row) {
          row = {
            id: 'cccccccc-cccc-4ccc-8ccc-' + String(++friendshipRenewal).padStart(12, '0'),
            otherUser: friendPeople[key],
            requestedById: friendPeople[key].id,
          };
          friendRows.push(row);
        }
        row.status = 'PENDING';
        row.respondedAt = null;
        row.requestedAt = new Date(Date.now() + ++friendshipRenewal * 1000).toISOString();
      },
      emit: (id) =>
        socketEvents.push(
          '42' +
            JSON.stringify([
              'workspace-message.created',
              {
                id,
                senderId: 'u2',
                content: 'A new project update is ready for review.',
                createdAt: new Date().toISOString(),
                workspaceId: wid,
              },
            ]),
        ),
    });
    assert.deepEqual(errors, []);
    assert.deepEqual(unknown, []);
    process.exit(0);
  }
  if (process.env.A11Y_ONLY === '1') {
    if (process.env.A11Y_AT === '1') {
      await verifyAssistiveTechnology(page, root, uid);
      assert.deepEqual(errors, []);
      process.exit(0);
    }
    if (process.env.A11Y_MODES === '1') {
      for (const theme of ['light', 'dark']) {
        profile.theme = theme;
        await page.goto(root + 'board');
        await page.getByRole('button', { name: 'Add task', exact: true }).waitFor();
        await verifyDisplayModes(page, 'board-' + theme);
      }
      await page.setViewportSize({ width: 844, height: 390 });
      await page.goto(root + 'settings');
      assert.ok(await page.locator('main').isVisible());
      await page.screenshot({ path: '/tmp/devup-a11y/screenshots/settings-landscape.png' });
      process.exit(0);
    }
    const shared = process.env.A11Y_SCOPE === 'shared';
    const workflow = process.env.A11Y_SCOPE === 'workflow';
    const quick = process.env.A11Y_SCOPE === 'quick' || shared || workflow;
    const languages = (process.env.A11Y_LANGUAGES || 'en').split(',');
    const views = [
      'home',
      'projects',
      'backlog',
      'board',
      'chat',
      'files',
      'notes',
      'team',
      'analytics',
      'activity',
      'github',
      'settings',
    ];
    await page.goto(root + 'home');
    for (const language of languages)
      for (const theme of quick ? ['light'] : ['light', 'dark'])
        for (const width of quick ? [1440] : [1440, 320]) {
          profile.theme = theme;
          await page.setViewportSize({ width, height: 950 });
          await page.evaluate((code) => localStorage.setItem('devup.language', code), language);
          for (const view of shared ? ['files'] : views) {
            await page.goto(root + view);
            await page.locator('#main').waitFor();
            const scanName = `workspace-${language}-${theme}-${width}-${view}`;
            await scanAccessibility(page, scanName);
            if (process.env.A11Y_VISUAL === '1') await verifyVisualAccess(page, scanName);
          }
        }
    if (shared) {
      await page.goto(root + 'files');
      await page.locator('.wu-files-table tbody tr').first().waitFor();
      await page.keyboard.press('Tab');
      assert.equal(
        await page.locator('.wu-skip-link').evaluate((el) => el === document.activeElement),
        true,
      );
      await page.keyboard.press('Enter');
      assert.equal(
        await page.locator('#main').evaluate((el) => el === document.activeElement),
        true,
      );
      for (const selector of [
        '.wu-profile-trigger',
        '.wu-workspace-switcher',
        '.wu-command-trigger',
      ]) {
        await page.locator(selector).click();
        await scanAccessibility(page, 'shared-' + selector.slice(1));
        await page.keyboard.press('Escape');
        await page.mouse.move(700, 600);
      }
      await page.getByRole('combobox', { name: 'Sort by', exact: true }).click();
      await scanAccessibility(page, 'shared-select');
      await page.keyboard.press('Escape');
      const opener = page.locator('.wu-list-item-name').first();
      await opener.click();
      await page.getByRole('dialog').waitFor();
      await scanAccessibility(page, 'shared-file-dialog');
      await page.keyboard.press('Escape');
      await page.waitForFunction(() =>
        document.activeElement?.classList.contains('wu-list-item-name'),
      );
    }
    if (workflow) {
      await page.goto(root + 'board');
      await page.getByRole('button', { name: 'Add task', exact: true }).click();
      const modal = page.getByRole('dialog');
      await modal.waitFor();
      assert.equal(
        await modal.evaluate((el) => el.tagName),
        'DIALOG',
        'Task form uses native modal isolation',
      );
      for (let i = 0; i < 16; i++) {
        await page.keyboard.press('Tab');
        assert.equal(
          await modal.evaluate((el) => el.contains(document.activeElement)),
          true,
          'Task form keeps keyboard focus',
        );
      }
      await scanAccessibility(page, 'workflow-task-create');
      await page.keyboard.press('Escape');
      await page.locator('.wu-task-card').first().click();
      await page.getByRole('dialog').waitFor();
      await scanAccessibility(page, 'workflow-task-detail');
      await page.keyboard.press('Escape');
      await page.goto(root + 'notes');
      await page.getByRole('button', { name: 'New note', exact: true }).click();
      await page.getByRole('dialog').waitFor();
      await scanAccessibility(page, 'workflow-note-editor');
      await page.keyboard.press('Escape');
      await page.goto(root + 'projects');
      await page.getByRole('button', { name: 'New project', exact: true }).click();
      await page.getByRole('dialog').waitFor();
      await scanAccessibility(page, 'workflow-project-editor');
      await page.keyboard.press('Escape');
      await page.goto(root + 'team');
      await page.getByRole('button', { name: 'Invite member', exact: true }).first().click();
      await page.getByRole('dialog').waitFor();
      await scanAccessibility(page, 'workflow-invitation');
      await page.keyboard.press('Escape');
      await page.goto(root + 'files');
      await page.getByRole('button', { name: 'Actions for Design.pdf', exact: true }).click();
      await page.getByRole('button', { name: 'Delete file', exact: true }).click();
      await page.getByRole('alertdialog').waitFor();
      await scanAccessibility(page, 'workflow-delete-confirmation');
      await page.keyboard.press('Escape');
      await page.goto(root + 'chat');
      await page.getByRole('button', { name: 'People', exact: true }).click();
      await page.locator('.wu-people-row').first().waitFor();
      await scanAccessibility(page, 'workflow-people');
      await page.keyboard.press('Escape');
      for (const section of [
        'profile',
        'security',
        'appearance',
        'notifications',
        'access',
        'board',
        'integrations',
        'archive',
      ]) {
        await page.goto(root + 'settings#' + section);
        await page.locator('#main').waitFor();
        await scanAccessibility(page, 'workflow-settings-' + section);
      }
    }
    await finishAccessibility();
    assert.deepEqual(errors, []);
    assert.deepEqual(unknown, []);
    process.exit(0);
  }
  if (process.env.FRIENDSHIPS_ONLY === '1') {
    const labels = {
      en: {
        people: 'People',
        friends: 'Friends',
        received: 'Received',
        sent: 'Sent',
        find: 'Find teammates',
        add: 'Add friend',
        accept: 'Accept',
        decline: 'Decline',
        cancel: 'Cancel request',
        remove: 'Remove friend',
        message: 'Message',
        close: 'Close people',
        refresh: 'Refresh people',
        retry: 'Try again',
      },
      fr: {
        people: 'Contacts',
        friends: 'Amis',
        received: 'Reçues',
        sent: 'Envoyées',
        find: 'Trouver des collègues',
        add: 'Ajouter un ami',
        accept: 'Accepter',
        decline: 'Refuser',
        cancel: 'Annuler la demande',
        remove: 'Retirer cet ami',
        message: 'Message',
        close: 'Fermer les contacts',
        refresh: 'Actualiser les contacts',
        retry: 'Réessayer',
      },
      es: {
        people: 'Personas',
        friends: 'Amigos',
        received: 'Recibidas',
        sent: 'Enviadas',
        find: 'Buscar compañeros',
        add: 'Añadir amigo',
        accept: 'Aceptar',
        decline: 'Rechazar',
        cancel: 'Cancelar solicitud',
        remove: 'Eliminar amigo',
        message: 'Mensaje',
        close: 'Cerrar personas',
        refresh: 'Actualizar personas',
        retry: 'Intentar de nuevo',
      },
    };
    await page.goto(root + 'chat');
    for (const [language, theme, width] of [
      ['en', 'light', 1440],
      ['en', 'dark', 390],
      ['fr', 'light', 1440],
      ['fr', 'dark', 390],
      ['es', 'light', 320],
      ['es', 'dark', 1440],
    ]) {
      resetFriendships();
      profile.theme = theme;
      const l = labels[language];
      await page.setViewportSize({ width, height: 950 });
      await page.evaluate((code) => localStorage.setItem('devup.language', code), language);
      await page.goto(root + 'chat');
      const openPeople = async () => {
        await page.locator('.wu-chat-layout').waitFor();
        const button = page.getByRole('button', { name: l.people, exact: true });
        if (!(await button.isVisible())) await page.locator('.wu-chat-back').click();
        await button.click();
        await page.locator('.wu-people-row').first().waitFor();
        await page.waitForFunction(() => {
          const box = document.querySelector('.wu-people-drawer').getBoundingClientRect();
          return box.x >= -0.5 && box.right <= innerWidth + 0.5;
        });
      };
      await openPeople();
      const drawer = page.locator('.wu-people-drawer');
      const tab = (key) => drawer.getByRole('tab', { name: new RegExp('^' + l[key]) });
      const row = (key) => drawer.locator(`[data-person-id="${friendPeople[key].id}"]`);
      assert.equal(await drawer.locator('.wu-people-row').count(), 2);
      assert.equal(
        await row('outside').locator('strong').innerText(),
        'Settings',
        'User names are not translated',
      );
      await page.screenshot({
        path: `/tmp/devup-migration-artifacts/friends-${language}-${theme}-${width}.png`,
      });
      assert.equal(await drawer.evaluate((el) => el.scrollWidth > el.clientWidth), false);
      await tab('received').click();
      assert.equal(
        await row('incoming').getByRole('button', { name: l.cancel, exact: true }).count(),
        0,
      );
      await row('incoming').getByRole('button', { name: l.accept, exact: true }).click();
      await row('incoming').waitFor({ state: 'hidden' });
      await row('decline').getByRole('button', { name: l.decline, exact: true }).click();
      await row('decline').waitFor({ state: 'hidden' });
      await tab('sent').click();
      await row('sent').getByRole('button', { name: l.cancel, exact: true }).click();
      await row('sent').waitFor({ state: 'hidden' });
      await tab('find').click();
      assert.equal(await drawer.locator(`[data-person-id="${uid}"]`).count(), 0);
      friendshipFailure = 'conflict';
      await row('add').getByRole('button', { name: l.add, exact: true }).click();
      await drawer.locator('p[role=alert]').waitFor();
      await row('add').getByRole('button', { name: l.add, exact: true }).click();
      await row('add').getByRole('button', { name: l.cancel, exact: true }).waitFor();
      await tab('friends').click();
      await row('remove')
        .getByRole('button', { name: new RegExp('^' + l.remove) })
        .click();
      await row('remove').getByRole('button', { name: l.remove, exact: true }).click();
      await row('remove').waitFor({ state: 'hidden' });
      await drawer.getByRole('button', { name: l.close, exact: true }).click();
      await page.reload();
      await openPeople();
      assert.equal(
        await drawer.locator('.wu-people-row').count(),
        2,
        'Accepted/removal state comes from the API after reload',
      );
      await row('outside').getByRole('button', { name: l.message, exact: true }).click();
      await drawer.waitFor({ state: 'hidden' });
      assert.match(page.url(), /dm-cccccccc/);
      await openPeople();
      friendshipFailure = 'load';
      await drawer.getByRole('button', { name: l.refresh, exact: true }).click();
      await drawer.locator('p[role=alert]').waitFor();
      friendshipFailure = '';
      await drawer.getByRole('button', { name: l.retry, exact: true }).click();
      await drawer.getByRole('alert').filter({ hasText: /.+/ }).waitFor({ state: 'hidden' });
      await drawer.getByRole('button', { name: l.close, exact: true }).click();
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(unknown, []);
    console.log(
      'Friendships passed: backend methods/IDs and permissions, send/accept/decline/cancel/remove, conflict/retry, reload persistence, user names preserved, direct messaging outside workspace, three languages, both themes, desktop/mobile.',
    );
    process.exit(0);
  }
  if (process.env.UPLOAD_FEEDBACK_ONLY === '1') {
    files.push({
      id: 'broken-image',
      displayName: 'Broken.png',
      mimeType: 'image/png',
      sizeBytes: '12',
      uploaderId: uid,
      createdAt: stamp,
    });
    await page.goto(root + 'files');
    await page.locator('.wu-files-table tbody tr').first().waitFor();
    const before = writes.filter((w) => w.path.endsWith('/files') && w.method === 'POST').length;
    await page.locator('input[type=file]').setInputFiles({
      name: 'fake.png',
      mimeType: 'image/png',
      buffer: Buffer.from('Plain text'),
    });
    await page
      .getByText('The file contents do not match its type. Choose the original file.', {
        exact: true,
      })
      .first()
      .waitFor();
    assert.equal(
      writes.filter((w) => w.path.endsWith('/files') && w.method === 'POST').length,
      before,
    );
    await page.locator('input[type=file]').setInputFiles({
      name: 'Upload check.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Notes'),
    });
    await page.getByRole('button', { name: 'Actions for Upload check.txt', exact: true }).waitFor();
    assert.equal(
      writes.filter((w) => w.path.endsWith('/files') && w.method === 'POST').length,
      before + 1,
    );
    await page.locator('.wu-list-item-name').filter({ hasText: 'Broken.png' }).click();
    await page
      .getByText('Image preview unavailable. Download the file to view it.', { exact: true })
      .waitFor();
    assert.equal(await page.locator('.wu-file-preview--fallback [data-kind=image]').count(), 1);
    assert.equal(
      await page.getByRole('dialog').getByRole('button', { name: 'Download', exact: true }).count(),
      1,
    );
    await page.keyboard.press('Escape');
    await page.locator('.wu-list-item-name').filter({ hasText: 'Upload check.txt' }).click();
    await page.locator('.wu-file-preview pre').waitFor();
    assert.equal(await page.locator('.wu-file-preview--fallback').count(), 0);
    assert.deepEqual(unknown, []);
    console.log(
      'Upload feedback passed: invalid image blocked before network, valid text uploads, broken image fallback with icon/download, and switching to a valid preview.',
    );
    process.exit(0);
  }
  if (process.env.FILE_ACTIONS_ONLY === '1') {
    const originalFiles = files.map((file) => ({ ...file }));
    const copy = {
      en: {
        actions: 'Actions for Upload check.txt',
        download: 'Download Design.pdf',
        remove: 'Delete file',
        title: 'Rename file',
        rename: 'Rename',
        filename: 'Filename',
        cancel: 'Cancel',
        pending: 'Renaming…',
      },
      fr: {
        actions: 'Actions pour Upload check.txt',
        download: 'Télécharger Design.pdf',
        remove: 'Supprimer le fichier',
        title: 'Renommer le fichier',
        rename: 'Renommer',
        filename: 'Nom du fichier',
        cancel: 'Annuler',
        pending: 'Renommage…',
      },
      es: {
        actions: 'Acciones para Upload check.txt',
        download: 'Descargar Design.pdf',
        remove: 'Eliminar archivo',
        title: 'Cambiar nombre del archivo',
        rename: 'Cambiar nombre',
        filename: 'Nombre del archivo',
        cancel: 'Cancelar',
        pending: 'Cambiando nombre…',
      },
    };
    await page.goto(root + 'files');
    for (const language of ['en', 'fr', 'es'])
      for (const [theme, width] of [
        ['light', 1440],
        ['dark', 390],
      ]) {
        files = originalFiles.map((file) => ({ ...file }));
        await page.setViewportSize({ width, height: 950 });
        await page.evaluate(
          ({ language, theme }) => {
            localStorage.setItem('devup.language', language);
            localStorage.setItem('devup.device-theme', theme);
            localStorage.setItem('devup:files:view', 'list');
          },
          { language, theme },
        );
        await page.goto(root + 'files');
        await page.locator('.wu-files-table tbody tr').first().waitFor();
        const downloaded = page.waitForEvent('download');
        await page.getByRole('button', { name: copy[language].download, exact: true }).click();
        assert.equal((await downloaded).suggestedFilename(), 'Design.pdf');
        await page.locator('input[type=file]').setInputFiles({
          name: 'Upload check.txt',
          mimeType: 'text/plain',
          buffer: Buffer.from('Upload regression'),
        });
        const action = page.getByRole('button', { name: copy[language].actions, exact: true });
        await action.waitFor();
        await action.click();
        await page
          .locator('.wu-action-menu:popover-open')
          .getByRole('button', { name: copy[language].title, exact: true })
          .click();
        let rename = page.getByRole('alertdialog', { name: copy[language].title, exact: true });
        await rename.waitFor();
        assert.equal(await rename.getByRole('textbox').inputValue(), 'Upload check.txt');
        const writesBefore = writes.filter(
          (w) => w.path.includes('/files/') && w.method === 'PATCH',
        ).length;
        await rename.getByRole('button', { name: copy[language].cancel, exact: true }).click();
        await rename.waitFor({ state: 'hidden' });
        assert.equal(
          writes.filter((w) => w.path.includes('/files/') && w.method === 'PATCH').length,
          writesBefore,
        );
        await page.locator('.wu-list-item-name').filter({ hasText: 'Upload check.txt' }).click();
        await page
          .getByRole('dialog')
          .getByRole('button', { name: copy[language].title, exact: true })
          .click();
        rename = page.getByRole('alertdialog', { name: copy[language].title, exact: true });
        const input = rename.getByRole('textbox', { name: copy[language].filename, exact: true });
        const save = rename.getByRole('button', { name: copy[language].rename, exact: true });
        assert(await save.isDisabled(), 'Unchanged names cannot be submitted');
        await input.fill('bad/name.txt');
        await save.click();
        await rename.locator('#file-rename-error').waitFor();
        assert.equal(
          writes.filter((w) => w.path.includes('/files/') && w.method === 'PATCH').length,
          writesBefore,
        );
        if (language === 'en' && theme === 'light')
          for (const status of [500, 403, 404]) {
            fileRenameFailure = status;
            await input.fill('Renamed upload.txt');
            await save.click();
            await rename.locator('#file-rename-error').waitFor();
            assert.equal(
              files.find((file) => file.id === 'f3').displayName,
              'Upload check.txt',
              'Failed rename keeps the original name',
            );
            await input.fill('Try again.txt');
          }
        fileRenameFailure = 0;
        fileRenameDelay = 350;
        await input.fill('  Renamed upload.txt  ');
        await save.click();
        await rename.getByRole('button', { name: copy[language].pending, exact: true }).waitFor();
        assert(await rename.getByRole('textbox').isDisabled());
        await rename.waitFor({ state: 'hidden' });
        fileRenameDelay = 0;
        await page
          .locator('.wu-file-detail-heading h3')
          .filter({ hasText: 'Renamed upload.txt' })
          .waitFor();
        assert.equal(
          await page.locator('.wu-recent-file').filter({ hasText: 'Renamed upload.txt' }).count(),
          1,
          'Recent files update immediately',
        );
        assert.equal(
          await page
            .locator('.wu-files-table .wu-list-item-name')
            .filter({ hasText: 'Renamed upload.txt' })
            .count(),
          1,
          'List updates immediately',
        );
        const change = writes
          .filter((w) => w.path.includes('/files/') && w.method === 'PATCH')
          .at(-1);
        assert.deepEqual(change.body, { displayName: 'Renamed upload.txt' });
        await page.keyboard.press('Escape');
        await page.getByRole('dialog').waitFor({ state: 'hidden' });
        await page.reload();
        const renamedAction = page.getByRole('button', {
          name: copy[language].actions.replace('Upload check.txt', 'Renamed upload.txt'),
          exact: true,
        });
        await renamedAction.waitFor();
        const renamedDownload = page.waitForEvent('download');
        await page
          .getByRole('button', {
            name: copy[language].download.replace('Design.pdf', 'Renamed upload.txt'),
            exact: true,
          })
          .click();
        assert.equal((await renamedDownload).suggestedFilename(), 'Renamed upload.txt');
        await renamedAction.click();
        const menu = page.locator('.wu-action-menu:popover-open');
        await menu.waitFor({ state: 'visible' });
        assert.equal(await menu.getByRole('button').count(), 2);
        await menu.getByRole('button', { name: copy[language].remove, exact: true }).click();
        await page
          .getByRole('alertdialog')
          .getByRole('button', { name: copy[language].remove, exact: true })
          .click();
        await page.getByRole('alertdialog').waitFor({ state: 'hidden' });
        await renamedAction.waitFor({ state: 'hidden' });
        assert.equal(
          files.some((file) => file.id === 'f3'),
          false,
        );
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
          false,
        );
      }
    files = originalFiles.map((file) => ({ ...file }));
    workspace.ownerId = 'other-owner';
    await page.evaluate(() => localStorage.setItem('devup.language', 'en'));
    await page.goto(root + 'files');
    await page.locator('.wu-files-table tbody tr').first().waitFor();
    const foreign = originalFiles.find((file) => file.uploaderId !== uid);
    const own = originalFiles.find((file) => file.uploaderId === uid);
    assert.equal(
      await page
        .getByRole('button', { name: 'Actions for ' + own.displayName, exact: true })
        .count(),
      1,
      'Uploaders retain rename access without being owners',
    );
    assert.equal(
      await page
        .getByRole('button', { name: 'Actions for ' + foreign.displayName, exact: true })
        .count(),
      0,
      'Other uploaders cannot rename',
    );
    await page.locator('.wu-list-item-name').filter({ hasText: foreign.displayName }).click();
    await page.getByRole('dialog').waitFor();
    assert.equal(
      await page
        .getByRole('dialog')
        .getByRole('button', { name: 'Rename file', exact: true })
        .count(),
      0,
    );
    workspace.archivedAt = stamp;
    await page.goto(root + 'files');
    await page.locator('.wu-files-table tbody tr').first().waitFor();
    assert.equal(
      await page.getByRole('button', { name: /^Actions for / }).count(),
      0,
      'Archived files are read-only',
    );
    assert.deepEqual(errors, []);
    assert.deepEqual(unknown, []);
    console.log(
      'Files passed: upload/download/rename/delete, cancel, validation before PATCH, 500/403/404 errors, pending feedback, immediate list/recent/preview updates, reload persistence, filename downloads, permissions, archived mode, EN/FR/ES and both themes/viewports.',
    );
    process.exit(0);
  }
  if (process.env.FILES_ONLY === '1') {
    files.push(
      ...Array.from({ length: 103 }, (_, i) => ({
        id: 'batch-' + i,
        displayName:
          i === 102 ? 'Beyond first hundred.pdf' : `Batch ${String(i).padStart(3, '0')}.txt`,
        mimeType: i === 102 ? 'application/pdf' : 'text/plain',
        sizeBytes: String(i === 102 ? 999999 : 200 + i),
        uploaderId: uid,
        createdAt: stamp,
        taskId: null,
      })),
    );
    await page.goto(root + 'files');
    await page.locator('.wu-files-table tbody tr').first().waitFor();
    assert.equal(await page.locator('.wu-files-table tbody tr').count(), 20);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    assert.equal(await page.locator('.wu-files-table tbody tr').count(), 20);
    await page.getByRole('searchbox', { name: 'Search files' }).fill('Beyond first hundred');
    await page
      .locator('.wu-list-item-name')
      .filter({ hasText: 'Beyond first hundred.pdf' })
      .waitFor();
    assert.equal(await page.locator('.wu-files-table tbody tr').count(), 1);
    await page.getByRole('searchbox', { name: 'Search files' }).fill('');
    await page.getByRole('button', { name: 'Documents', exact: true }).click();
    assert.equal(await page.locator('.wu-files-table tbody tr').count(), 2);
    assert.equal(
      await page.locator('.wu-recent-file').count(),
      4,
      'Recent files remain independent of filters',
    );
    await page.getByRole('button', { name: 'All files', exact: true }).click();
    await pickOption(page, page.getByRole('combobox', { name: 'Sort by', exact: true }), 'size');
    assert.match(
      await page.locator('.wu-files-table tbody tr').first().innerText(),
      /Beyond first hundred/,
    );
    await pickOption(page, page.getByRole('combobox', { name: 'Uploaded by', exact: true }), 'u2');
    assert.equal(await page.locator('.wu-files-table tbody tr').count(), 1);
    await page.getByRole('button', { name: 'Grid view', exact: true }).click();
    assert.equal(await page.locator('.wu-file-card').count(), 1);
    await page.screenshot({ path: '/tmp/devup-migration-artifacts/files-query-contract.png' });
    assert.deepEqual(errors, []);
    assert.deepEqual(unknown, []);
    console.log(
      'Files passed: strict page/limit API, 105 files across backend pages, local pagination, search beyond first 100, category/uploader filters, sorting, grid and independent recent files.',
    );
    process.exit(0);
  }
  if (process.env.DARK_ONLY === '1') {
    profile.theme = 'dark';
    function ratio(a, b) {
      const lum = (c) => {
        const values = c
          .match(/[\d.]+/g)
          .slice(0, 3)
          .map(Number)
          .map((v) => {
            v /= 255;
            return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
          });
        return values[0] * 0.2126 + values[1] * 0.7152 + values[2] * 0.0722;
      };
      const x = lum(a),
        y = lum(b);
      return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
    }
    const sections = [
      'General',
      'Access',
      'Board settings',
      'Integrations',
      'Archive',
      'Profile',
      'Security',
      'Appearance',
      'Notifications',
    ];
    if (!process.env.DARK_SKIP_VIEWS)
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 950 });
        for (const name of [
          'home',
          'projects',
          'board',
          'backlog',
          'notes',
          'files',
          'team',
          'github',
          'analytics',
          'activity',
          'chat',
          'settings',
        ]) {
          await page.goto(root + name);
          await page.locator('.wu-page').waitFor();
          await page.waitForTimeout(100);
          assert.equal(
            await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
            false,
            name + ' dark overflow',
          );
          const colors = await page.locator('.workspace-app').evaluate((e) => {
            const c = getComputedStyle(e),
              out = {};
            for (const key of [
              '--wu-canvas',
              '--wu-surface',
              '--wu-ink',
              '--wu-muted',
              '--wu-subtle',
            ])
              out[key] = c.getPropertyValue(key).trim();
            const toRgb = (value) => {
              const x = document.createElement('span');
              x.style.color = value;
              e.append(x);
              const rgb = getComputedStyle(x).color;
              x.remove();
              return rgb;
            };
            return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, toRgb(v)]));
          });
          assert.ok(ratio(colors['--wu-ink'], colors['--wu-surface']) >= 7, 'Primary contrast');
          assert.ok(
            ratio(colors['--wu-muted'], colors['--wu-surface']) >= 4.5,
            'Metadata contrast',
          );
          assert.ok(ratio(colors['--wu-subtle'], colors['--wu-surface']) >= 4.5, 'Subtle contrast');
          await page.screenshot({
            path: '/tmp/devup-migration-artifacts/dark-refinement-' + name + '-' + width + '.png',
          });
        }
        for (const name of sections) {
          if (width <= 900) {
            await page.getByRole('button', { name: /^Settings section:/ }).click();
            await page
              .getByRole('dialog', { name: 'Settings sections', exact: true })
              .getByRole('button', { name, exact: true })
              .click();
          } else
            await page
              .getByRole('navigation', { name: 'Settings sections' })
              .getByRole('button', { name, exact: true })
              .click();
          await page.screenshot({
            path:
              '/tmp/devup-migration-artifacts/dark-settings-' +
              name.replaceAll(' ', '-') +
              '-' +
              width +
              '.png',
          });
          assert.equal(
            await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
            false,
          );
        }
      }
    await page.setViewportSize({ width: 1440, height: 950 });
    const hoverColors = [];
    for (const [name, selector] of [
      ['files', '.wu-files-table tbody tr'],
      ['team', '.wu-team-table tbody tr'],
      ['backlog', '.wu-list-table tbody tr'],
    ]) {
      await page.goto(root + name);
      if (name === 'files')
        await page.getByRole('button', { name: 'List view', exact: true }).click();
      const row = page.locator(selector).first();
      await row.waitFor();
      await row.hover();
      await page.waitForTimeout(160);
      hoverColors.push(await row.evaluate((e) => getComputedStyle(e).backgroundColor));
    }
    assert.equal(new Set(hoverColors).size, 1, 'Dark row hovers remain unified');
    await page.goto(root + 'files');
    const primary = page.getByRole('button', { name: 'Upload file', exact: true });
    await primary.waitFor();
    const fg = await primary.evaluate((e) => getComputedStyle(e).color);
    assert.ok(ratio(fg, 'rgb(112,79,173)') >= 4.5, 'Primary button text contrast');
    await page.getByRole('button', { name: 'Search tasks and pages', exact: true }).click();
    await page.locator('.wu-command-dialog[open]').waitFor();
    const raised = await page
      .locator('.wu-command-dialog')
      .evaluate((e) => getComputedStyle(e).backgroundColor);
    assert.equal(raised, 'rgb(40, 42, 48)');
    assert.equal(
      await page
        .locator('.wu-command-input input')
        .evaluate((e) => getComputedStyle(e).outlineStyle),
      'none',
    );
    await page.screenshot({ path: '/tmp/devup-migration-artifacts/dark-search-overlay.png' });
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Account menu for Alex Morgan', exact: true }).click();
    assert.equal(
      await page.locator('.wu-profile-menu').evaluate((e) => getComputedStyle(e).backgroundColor),
      raised,
    );
    await page.screenshot({ path: '/tmp/devup-migration-artifacts/dark-account-menu.png' });
    await page.keyboard.press('Escape');
    await page.goto(root + 'notes');
    await page.getByRole('button', { name: 'New note', exact: true }).click();
    await page.getByRole('textbox', { name: 'Note content', exact: true }).waitFor();
    assert.equal(
      await page.locator('.wu-native-drawer').evaluate((e) => getComputedStyle(e).backgroundColor),
      raised,
    );
    await page.screenshot({ path: '/tmp/devup-migration-artifacts/dark-note-editor.png' });
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await page.goto(root + 'files');
    await page.locator('.wu-file-type').first().waitFor();
    const accents = await page.evaluate(() => {
      const host = document.querySelector('.workspace-app'),
        sample = document.querySelector('.wu-file-type');
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext('2d');
      const rgb = (value) => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = value;
        ctx.fillRect(0, 0, 1, 1);
        const d = ctx.getImageData(0, 0, 1, 1).data;
        return `rgb(${d[0]}, ${d[1]}, ${d[2]})`;
      };
      const result = [];
      for (const kind of [
        'pdf',
        'design',
        'archive',
        'spreadsheet',
        'presentation',
        'image',
        'video',
        'audio',
        'code',
        'document',
        'other',
      ]) {
        const el = sample.cloneNode(true);
        el.dataset.kind = kind;
        host.append(el);
        const c = getComputedStyle(el);
        result.push({ kind, fg: rgb(c.color), bg: rgb(c.backgroundColor) });
        el.remove();
      }
      for (const tone of ['blue', 'violet', 'pink', 'mint', 'orange', 'red', 'neutral']) {
        const el = document.createElement('span');
        el.className = 'wu-pill wu-pill--' + tone;
        el.textContent = tone;
        host.append(el);
        const c = getComputedStyle(el);
        result.push({ tone, fg: rgb(c.color), bg: rgb(c.backgroundColor) });
        el.remove();
      }
      return result;
    });
    assert.equal(
      new Set(accents.filter((a) => a.kind).map((a) => a.fg)).size,
      11,
      'File formats retain distinct colors',
    );
    for (const accent of accents)
      assert.ok(
        ratio(accent.fg, accent.bg) >= 4.5,
        'Dark accent contrast: ' + (accent.kind ?? accent.tone),
      );
    await page.goto(root + 'home');
    const stage = page.locator('.devup-distribution [data-chart-label]').first();
    await stage.hover();
    await page.getByRole('tooltip').waitFor();
    assert.match(await page.getByRole('tooltip').innerText(), /task/);
    assert.equal(
      await page.getByRole('tooltip').evaluate((e) => getComputedStyle(e).backgroundColor),
      'rgb(40, 42, 48)',
    );
    await page.keyboard.press('Escape');
    assert.equal(await page.getByRole('tooltip').count(), 0);
    await stage.focus();
    await page.getByRole('tooltip').waitFor();
    await page.screenshot({ path: '/tmp/devup-migration-artifacts/dark-stage-tooltip.png' });
    assert.equal(
      await page
        .locator('.wu-home-progress-bar')
        .evaluate((e) => getComputedStyle(e).backgroundColor),
      'rgb(58, 62, 71)',
    );
    await page.setViewportSize({ width: 390, height: 950 });
    await page.goto(root + 'github');
    await page.locator('.wu-github-activity__point').first().focus();
    await page.getByRole('tooltip').waitFor();
    const tip = await page.getByRole('tooltip').boundingBox();
    assert.ok(tip.x >= 0 && tip.x + tip.width <= 390, 'Mobile chart tooltip stays inside viewport');
    await page.screenshot({
      path: '/tmp/devup-migration-artifacts/dark-github-tooltip-mobile.png',
    });
    await page.setViewportSize({ width: 1440, height: 950 });
    await page.goto(root + 'analytics');
    const dayBar = page.locator('.wu-analytics-bar').first();
    await dayBar.focus();
    await page.getByRole('tooltip').waitFor();
    await page.screenshot({ path: '/tmp/devup-migration-artifacts/dark-analytics-tooltip.png' });
    await dayBar.press('Enter');
    await page.locator('dialog[open]').waitFor();
    await page.keyboard.press('Escape');
    await page.goto(root + 'settings#profile');
    const disabledSave = page.getByRole('button', { name: 'Save username', exact: true });
    await disabledSave.waitFor();
    assert.equal(await disabledSave.isDisabled(), true);
    assert.equal(await disabledSave.evaluate((e) => getComputedStyle(e).opacity), '1');
    assert.equal(await disabledSave.evaluate((e) => getComputedStyle(e).cursor), 'not-allowed');
    await page.screenshot({
      path: '/tmp/devup-migration-artifacts/dark-disabled-profile-control.png',
    });
    await page
      .getByRole('navigation', { name: 'Settings sections' })
      .getByRole('button', { name: 'Notifications', exact: true })
      .click();
    const badge = page.getByRole('switch', { name: 'Show unread notification badge', exact: true });
    await badge.focus();
    const wasChecked = await badge.isChecked();
    await badge.press('Space');
    await page.waitForFunction(
      (expected) =>
        document.querySelector('input[aria-label="Show unread notification badge"]')?.checked ===
        expected,
      !wasChecked,
    );
    await badge.focus();
    assert.equal(await badge.isChecked(), !wasChecked);
    assert.equal(
      await page.locator('.wu-switch-slider').evaluate((e) => getComputedStyle(e).outlineStyle),
      'solid',
    );
    await page.screenshot({ path: '/tmp/devup-migration-artifacts/dark-keyboard-switch.png' });
    await page.goto(root + 'files');
    await page.getByRole('button', { name: 'List view', exact: true }).click();
    const selectedRow = page.locator('.wu-files-table tbody tr').first();
    await selectedRow.waitFor();
    await selectedRow.evaluate((e) => e.setAttribute('aria-selected', 'true'));
    await selectedRow.hover();
    await page.waitForFunction(
      () =>
        getComputedStyle(document.querySelector('tr[aria-selected="true"]')).backgroundColor ===
        'rgb(48, 43, 64)',
    );
    assert.equal(
      await selectedRow.evaluate((e) => getComputedStyle(e).backgroundColor),
      'rgb(48, 43, 64)',
    );
    await selectedRow.evaluate((e) => e.removeAttribute('aria-selected'));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert.equal(
      await page.locator('.workspace-app').evaluate((e) => {
        const sk = document.createElement('span');
        sk.className = 'wu-skeleton';
        e.append(sk);
        const animation = getComputedStyle(sk).animationName;
        sk.remove();
        return animation;
      }),
      'none',
    );
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    profile.theme = 'light';
    await page.goto(root + 'home');
    await page.locator('.wu-page-heading').waitFor();
    assert.equal(
      await page
        .locator('.workspace-app')
        .evaluate((e) => getComputedStyle(e).getPropertyValue('--wu-canvas').trim()),
      '#f5f6f8',
    );
    assert.deepEqual(errors, []);
    assert.deepEqual(unknown, []);
    console.log(
      'Dark mode passed: 24 page views, 18 Settings views, AA text/button contrast, unified row hovers, raised search/account/editor surfaces, single input focus, light-token preservation.',
    );
  } else if (process.env.SETTINGS_ONLY === '1') {
    const sections = [
      'General',
      'Access',
      'Board settings',
      'Integrations',
      'Archive',
      'Profile',
      'Security',
      'Appearance',
      'Notifications',
    ];
    async function select(name, width = 1440) {
      if (width <= 900) {
        await page.getByRole('button', { name: /^Settings section:/ }).click();
        await page
          .getByRole('dialog', { name: 'Settings sections', exact: true })
          .getByRole('button', { name, exact: true })
          .click();
      } else
        await page
          .getByRole('navigation', { name: 'Settings sections', exact: true })
          .getByRole('button', { name, exact: true })
          .click();
      assert.equal(
        await page.locator('.wu-settings-section-nav [aria-current=page]').innerText(),
        name,
      );
    }
    if (!process.env.SETTINGS_SKIP_VIEWS)
      for (const [width, theme] of [
        [1440, 'light'],
        [390, 'light'],
        [1440, 'dark'],
      ]) {
        profile.theme = theme;
        await page.setViewportSize({ width, height: 950 });
        await page.goto(root + 'settings');
        await page.reload();
        await page.locator('.wu-settings-layout').waitFor();
        for (const name of sections) {
          await select(name, width);
          await page.waitForTimeout(80);
          assert.equal(
            await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
            false,
            name + ' overflow',
          );
          await page.screenshot({
            path:
              '/tmp/devup-migration-artifacts/settings-' +
              name.replaceAll(' ', '-') +
              '-' +
              width +
              '-' +
              theme +
              '.png',
          });
        }
      }
    for (const [width, theme] of [
      [1440, 'light'],
      [390, 'light'],
      [390, 'dark'],
    ]) {
      profile.theme = theme;
      await page.setViewportSize({ width, height: 568 });
      await page.goto(root + 'settings#profile');
      await page.reload();
      await page.locator('.wu-settings-panel').waitFor();
      const panel = page.locator('.wu-settings-panel');
      const heading = page.locator('.wu-page-heading');
      const headerY = (await heading.boundingBox()).y;
      assert.ok(
        await panel.evaluate((e) => e.scrollHeight > e.clientHeight),
        'Short screen has scrollable settings content',
      );
      await panel.evaluate((e) => (e.scrollTop = e.scrollHeight));
      assert.ok(await panel.evaluate((e) => e.scrollTop > 0));
      assert.equal((await heading.boundingBox()).y, headerY, 'Settings heading stays fixed');
      assert.equal(
        await page.locator('.wu-page--settings').evaluate((e) => e.scrollTop),
        0,
        'Outer page does not scroll',
      );
      assert.equal(await page.evaluate(() => document.documentElement.scrollTop), 0);
      await select('Appearance', width);
      assert.equal(
        await panel.evaluate((e) => e.scrollTop),
        0,
        'Switching sections resets internal scroll',
      );
      await page.screenshot({
        path: `/tmp/devup-migration-artifacts/settings-fixed-${theme}-${width}.png`,
      });
      if (width === 390) {
        const trigger = page.getByRole('button', { name: /^Settings section:/ });
        await trigger.click();
        const drawer = page.getByRole('dialog', { name: 'Settings sections', exact: true });
        await drawer.waitFor();
        await drawer.evaluate((e) =>
          Promise.all(e.getAnimations().map((animation) => animation.finished)),
        );
        const drawerBox = await drawer.boundingBox();
        assert.ok(
          drawerBox.x >= 0 && drawerBox.x + drawerBox.width <= 350,
          'Navigation drawer is fully visible and leaves a backdrop',
        );
        await page.screenshot({
          path: `/tmp/devup-migration-artifacts/settings-navigation-drawer-${theme}.png`,
        });
        for (let i = 0; i < 13; i++) {
          await page.keyboard.press('Tab');
          assert.equal(
            await drawer.evaluate((e) => e.contains(document.activeElement)),
            true,
            'Keyboard focus stays in navigation drawer',
          );
        }
        await page.keyboard.press('Escape');
        await drawer.waitFor({ state: 'hidden' });
        assert.equal(
          await trigger.evaluate((e) => e === document.activeElement),
          true,
          'Escape returns focus to trigger',
        );
        await trigger.click();
        await page.mouse.click(385, 300);
        await drawer.waitFor({ state: 'hidden' });
        await trigger.click();
        await drawer
          .getByRole('button', { name: 'Close settings navigation', exact: true })
          .click();
        await drawer.waitFor({ state: 'hidden' });
        await trigger.click();
        await page.setViewportSize({ width: 1440, height: 568 });
        await drawer.waitFor({ state: 'hidden' });
      }
    }
    profile.theme = 'light';
    await page.setViewportSize({ width: 1440, height: 950 });
    await page.goto(root + 'settings#profile');
    await page.getByRole('textbox', { name: 'Username', exact: true }).waitFor();
    await page.getByRole('textbox', { name: 'Username', exact: true }).fill('Alex Updated');
    await page.getByRole('button', { name: 'Save username', exact: true }).click();
    await page.waitForFunction(
      () =>
        document.querySelector('.wu-settings-section-nav [aria-current=page]')?.textContent ===
        'Profile',
    );
    assert.equal(profile.username, 'Alex Updated');
    await select('Appearance');
    await page.getByRole('button', { name: 'Use dark theme', exact: true }).click();
    await page.waitForFunction(
      () => document.querySelector('.workspace-app')?.dataset.theme === 'dark',
    );
    assert.equal(
      await page.locator('.wu-settings-section-nav [aria-current=page]').innerText(),
      'Appearance',
    );
    await page.reload();
    await page.getByRole('button', { name: 'Use dark theme', exact: true }).waitFor();
    assert.equal(
      await page.locator('.wu-settings-section-nav [aria-current=page]').innerText(),
      'Appearance',
    );
    await select('Notifications');
    await page.locator('.wu-settings-panel .wu-switch').first().click();
    await page.waitForTimeout(120);
    assert.equal(profile.notificationBadge, false);
    assert.equal(
      await page.locator('.wu-settings-section-nav [aria-current=page]').innerText(),
      'Notifications',
    );
    await page.getByRole('switch', { name: 'Show unread notification badge', exact: true }).focus();
    await page.keyboard.press('Space');
    await page.waitForTimeout(120);
    assert.equal(profile.notificationBadge, true, 'Notification switch works from the keyboard');
    await select('Board settings');
    await page.getByRole('spinbutton', { name: /Active work limit/ }).fill('7');
    await page.getByRole('heading', { name: 'Board settings', exact: true }).click();
    await page.waitForTimeout(120);
    assert.equal(kanban.activeWipLimit, 7);
    assert.equal(
      await page.locator('.wu-settings-section-nav [aria-current=page]').innerText(),
      'Board settings',
    );
    await select('General');
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Updated workspace');
    await page.getByRole('heading', { name: 'Workspace profile', exact: true }).click();
    await page.waitForTimeout(120);
    assert.equal(workspace.name, 'Updated workspace');
    assert.equal(
      await page.locator('.wu-settings-section-nav [aria-current=page]').innerText(),
      'General',
    );
    await select('Archive');
    await page.getByRole('button', { name: 'Archive workspace', exact: true }).click();
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.equal(
      writes.some((w) => w.path.endsWith('/archive')),
      false,
    );
    assert.deepEqual(errors, []);
    assert.deepEqual(unknown, []);
    console.log(
      'Settings passed: 27 section/theme/mobile views, short-screen internal scroll and section reset, fixed heading, mobile navigation drawer, focus trap/restoration, Escape/backdrop/close dismissal, resize recovery, profile/theme/notification/workspace/board saves stay in section, direct links/reload, archive cancellation.',
    );
  } else {
    for (const [width, theme] of [
      [1440, 'light'],
      [390, 'light'],
      [1440, 'dark'],
    ]) {
      profile.theme = theme;
      await page.setViewportSize({ width, height: 950 });
      for (const name of [
        'home',
        'projects',
        'board',
        'backlog',
        'notes',
        'files',
        'team',
        'github',
        'analytics',
        'activity',
        'chat',
        'settings',
      ]) {
        await page.goto(root + name);
        await page.locator('.wu-page').waitFor();
        await page.waitForTimeout(200);
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
          false,
          name + ' overflow ' + width,
        );
        await page.screenshot({
          path: '/tmp/devup-migration-artifacts/' + name + '-' + width + '-' + theme + '.png',
        });
      }
    }
    profile.theme = 'light';
    await page.setViewportSize({ width: 1440, height: 950 });
    await page.goto(root + 'notes');
    await page.getByRole('button', { name: 'Pin note: Planning notes', exact: true }).click();
    await page.waitForTimeout(100);
    assert.ok(notes[0].pinnedAt);
    await page.getByRole('button', { name: 'New note', exact: true }).click();
    await page.getByRole('textbox', { name: 'Title', exact: true }).fill('Rich migration note');
    await page
      .getByRole('textbox', { name: 'Note content', exact: true })
      .fill('Content supported by the existing notes API.');
    await page.getByRole('button', { name: 'Create note', exact: true }).click();
    await page.waitForTimeout(200);
    assert.equal(notes.length, 2);
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await page
      .getByRole('textbox', { name: 'Note content', exact: true })
      .fill('Revision-safe editor update.');
    await page.getByRole('button', { name: 'Done editing', exact: true }).click();
    await page.getByRole('button', { name: 'Edit', exact: true }).waitFor();
    await page.goto(root + 'board');
    await page
      .getByRole('button', { name: 'Move to a position for Polish mobile layout', exact: true })
      .click();
    await pickOption(
      page,
      page.getByRole('combobox', { name: 'Destination column', exact: true }),
      'READY',
    );
    await page.getByRole('button', { name: 'Move task', exact: true }).click();
    await page.waitForTimeout(100);
    const transition = writes.find((w) => w.path === 'tasks/t1/transition');
    assert.equal(transition.body.toStatus, 'READY');
    assert.ok(!('boardColumnId' in transition.body));
    await page.goto(root + 'files');
    await page.getByRole('button', { name: 'Documents', exact: true }).click();
    await page.waitForTimeout(100);
    assert.equal(await page.locator('.wu-files-table tbody tr').count(), 1);
    assert.equal(await page.locator('.wu-recent-file').count(), 2);
    await page.getByRole('button', { name: 'Grid view', exact: true }).click();
    await page.locator('.wu-file-card').first().waitFor();
    await page.getByRole('button', { name: 'All files', exact: true }).click();
    await page.locator('input[type=file]').setInputFiles({
      name: 'Upload check.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Upload regression'),
    });
    await page.waitForFunction(() => document.body.textContent.includes('Upload check.txt'));
    assert.equal(files.length, 3);
    await page.goto(root + 'github');
    await page.getByRole('button', { name: 'Sync', exact: true }).click();
    await page.getByRole('status').filter({ hasText: 'Repository synced.' }).waitFor();
    assert.equal(
      await page
        .getByRole('tablist', { name: 'GitHub navigation' })
        .getByRole('tab', { name: 'Collaborators', exact: true })
        .count(),
      1,
    );
    const githubTabs = page.getByRole('tablist', { name: 'GitHub navigation' }),
      repositoryTab = githubTabs.getByRole('tab', { name: 'Repository', exact: true }),
      branchesTab = githubTabs.getByRole('tab', { name: 'Branches', exact: true });
    await repositoryTab.focus();
    await repositoryTab.press('ArrowRight');
    assert.equal(await branchesTab.evaluate((e) => e === document.activeElement), true);
    assert.equal(
      await repositoryTab.getAttribute('aria-selected'),
      'true',
      'Arrow navigation does not activate a panel',
    );
    await branchesTab.press('Enter');
    assert.equal(await branchesTab.getAttribute('aria-selected'), 'true');
    assert.equal(
      await page.getByRole('tabpanel').getAttribute('aria-labelledby'),
      await branchesTab.getAttribute('id'),
    );
    await branchesTab.press('Home');
    await repositoryTab.press('Space');
    assert.equal(await repositoryTab.getAttribute('aria-selected'), 'true');

    await page.getByRole('button', { name: 'Repository actions', exact: true }).click();
    page.once('dialog', (dialog) => dialog.dismiss());
    await page.getByRole('button', { name: 'Disconnect repository', exact: true }).click();
    await page
      .getByRole('tablist', { name: 'GitHub navigation' })
      .getByRole('tab', { name: 'Branches', exact: true })
      .click();
    await page.locator('.wu-gbranches__table').waitFor();
    assert.deepEqual(errors, []);
    assert.deepEqual(unknown, []);
    console.log(
      JSON.stringify(
        {
          views: 36,
          errors,
          unknown,
          writes: writes.map((w) => ({ path: w.path, method: w.method })),
          checks:
            'current Notes DTO, Backlog/TODO workflow and transition payload, authenticated multipart upload, Files tabs/grid/recent files, GitHub stats/contributors/collaborators/sync/branches and disconnect cancellation',
        },
        null,
        2,
      ),
    );
  }
} catch (error) {
  console.error('Failed view:', page.url(), 'Browser errors:', errors);
  if (process.env.DROPDOWNS_ONLY) {
    console.error(
      await page.locator('.wu-select-trigger').evaluateAll((elements) =>
        elements.map((e) => ({
          label: e.getAttribute('aria-label'),
          expanded: e.getAttribute('aria-expanded'),
          text: e.textContent,
        })),
      ),
    );
    await page.screenshot({ path: '/tmp/devup-migration-artifacts/dropdown-failure.png' });
  }
  throw error;
} finally {
  await browser.close();
}
