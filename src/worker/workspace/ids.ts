/** Short random id such as "task-3f9a1c07be42". Forty-eight bits are plenty inside one visitor's workspace. */
export const newId = (prefix: string): string => `${prefix}-${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`;
