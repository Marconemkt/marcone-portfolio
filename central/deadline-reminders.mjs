import {jobsStages, today} from './model.mjs?v=periodo-1';

export function deliveriesDueToday(jobs, now = new Date()) {
  const date = today(now);
  return jobs.filter(job => job.due_on === date && Object.hasOwn(jobsStages,job.stage) &&
    job.stage !== 'delivered' && job.stage !== 'canceled');
}
