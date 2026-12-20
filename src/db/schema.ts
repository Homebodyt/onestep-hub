import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';
import type { GradeDdaysMap } from '../types/portal.ts';

export const schoolSettings = pgTable('school_settings', {
  id: integer('id').primaryKey(),
  schoolName: text('school_name').notNull(),
  academicYear: integer('academic_year').notNull(),
  semester: text('semester').notNull(),
  deptCodeHash: text('dept_code_hash'),
  ddayTitle: text('dday_title').notNull(),
  ddayDate: text('dday_date').notNull(),
  gradeDdays: jsonb('grade_ddays').$type<GradeDdaysMap>().notNull(),
  lunchMenu: text('lunch_menu').notNull(),
  smartboardBanner: text('smartboard_banner').notNull(),
  sessionSecret: text('session_secret').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').unique(),
  email: text('email'),
  role: text('role').notNull(), // 'admin' | 'homeroom' | 'student'
  loginId: text('login_id').notNull().unique(),
  name: text('name').notNull(),
  passwordHash: text('password_hash').notNull(),
  grade: integer('grade'),
  classNum: integer('class_num'),
  studentNum: integer('student_num'),
  department: text('department').notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const notices = pgTable('notices', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  content: text('content').notNull(),
  category: text('category').notNull(),
  department: text('department').notNull(),
  authorName: text('author_name').notNull(),
  authorUserId: integer('author_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  targetGrade: integer('target_grade').default(0).notNull(),
  targetClass: integer('target_class').default(0).notNull(),
  isPinned: boolean('is_pinned').default(false).notNull(),
  isUrgent: boolean('is_urgent').default(false).notNull(),
  showOnBoard: boolean('show_on_board').default(true).notNull(),
  dueDate: text('due_date'),
  attachmentLabel: text('attachment_label'),
  attachmentUrl: text('attachment_url'),
  status: text('status').default('published').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const classBoards = pgTable('class_boards', {
  classKey: text('class_key').primaryKey(),
  grade: integer('grade').notNull(),
  classNum: integer('class_num').notNull(),
  theme: text('theme').default('clean-white').notNull(),
  homeroomBanner: text('homeroom_banner').default('').notNull(),
  dutyNumbers: text('duty_numbers').default('').notNull(),
  timetableText: text('timetable_text').default('').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  notices: many(notices),
}));

export const noticesRelations = relations(notices, ({ one }) => ({
  author: one(users, {
    fields: [notices.authorUserId],
    references: [users.id],
  }),
}));

export type DbSchoolSettings = typeof schoolSettings.$inferSelect;
export type DbUser = typeof users.$inferSelect;
export type DbNotice = typeof notices.$inferSelect;
export type DbClassBoard = typeof classBoards.$inferSelect;
