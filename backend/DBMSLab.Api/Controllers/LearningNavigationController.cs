using DBMSLab.Api.Data;
using DBMSLab.Api.Domain;
using DBMSLab.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DBMSLab.Api.Controllers;

/// <summary>
/// Learning outline with per-item and aggregate progress. Unlike the legacy
/// progress endpoint, this counts lessons AND tests, and never other users' data.
/// </summary>
[ApiController]
[Authorize]
[Route("api/me/courses/{courseId:guid}/navigation")]
public sealed class LearningNavigationController(AppDbContext db, LearningAccessService access) : ControllerBase
{
    public sealed record ProgressSummaryDto(int Completed, int Total, int Percent, string Status);
    public sealed record NavigationItemDto(
        Guid Id, string Title, string Type, int SortOrder, string Status, DateTime? LastActivityUtc);
    public sealed record NavigationTopicDto(
        Guid Id, string Title, string Description, int SortOrder,
        ProgressSummaryDto Progress, IReadOnlyList<NavigationItemDto> Items);
    public sealed record NavigationModuleDto(
        Guid Id, string Title, string Description, int SortOrder,
        ProgressSummaryDto Progress, IReadOnlyList<NavigationTopicDto> Topics);
    public sealed record NavigationCourseDto(
        Guid Id, string Title, string Description, ProgressSummaryDto Progress,
        NavigationItemDto? ContinueItem, IReadOnlyList<NavigationModuleDto> Modules);

    [HttpGet]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    [ProducesResponseType(typeof(NavigationCourseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<NavigationCourseDto>> Get(Guid courseId, CancellationToken ct)
    {
        var userId = await access.RequireUserIdAsync(User);
        var course = await db.Courses.AsNoTracking()
            .AsSplitQuery()
            .Include(c => c.Modules).ThenInclude(m => m.Topics).ThenInclude(t => t.Lessons)
            .SingleOrDefaultAsync(c => c.Id == courseId, ct);

        if (course is null) return NotFound();
        if (course.Status != CourseStatus.Published) return Forbid();
        if (!await db.CourseEnrollments.AsNoTracking()
                .AnyAsync(e => e.CourseId == courseId && e.UserId == userId, ct))
            return Forbid();

        var testRows = await db.Tests.AsNoTracking()
            .Where(test => test.Topic.Module.CourseId == courseId)
            .Select(test => new { test.Id, test.TopicId, test.Title, test.SortOrder })
            .ToListAsync(ct);
        var lessonRows = await db.LessonProgresses.AsNoTracking()
            .Where(p => p.UserId == userId && p.Lesson.Topic.Module.CourseId == courseId)
            .Select(p => new { p.LessonId, p.Status, p.UpdatedAt })
            .ToListAsync(ct);
        var attemptRows = await db.TestAttempts.AsNoTracking()
            .Where(a => a.UserId == userId && a.Test.Topic.Module.CourseId == courseId)
            .Select(a => new { a.TestId, a.IsPassed, a.CompletedAt, a.StartedAt })
            .ToListAsync(ct);

        var lessonProgress = lessonRows.ToDictionary(p => p.LessonId);
        var attempts = attemptRows.GroupBy(a => a.TestId)
            .ToDictionary(g => g.Key, g => new
            {
                Passed = g.Any(a => a.IsPassed),
                LastActivity = g.Max(a => a.CompletedAt ?? a.StartedAt)
            });
        var testsByTopic = testRows.GroupBy(t => t.TopicId)
            .ToDictionary(g => g.Key, g => g.ToList());

        var modules = course.Modules.OrderBy(m => m.SortOrder)
            .ThenBy(m => m.Id)
            .Select(module =>
            {
                var topics = module.Topics.OrderBy(t => t.SortOrder)
                    .ThenBy(t => t.Id)
                    .Select(topic =>
                    {
                        var items = new List<NavigationItemDto>();
                        foreach (var lesson in topic.Lessons.Where(l => l.IsPublished))
                        {
                            var recorded = lessonProgress.TryGetValue(lesson.Id, out var saved);
                            items.Add(new NavigationItemDto(
                                lesson.Id, lesson.Title, "lesson", lesson.SortOrder,
                                recorded ? saved!.Status.ToString() : "NotStarted",
                                recorded ? saved!.UpdatedAt : null));
                        }

                        if (testsByTopic.TryGetValue(topic.Id, out var topicTests))
                        {
                            foreach (var test in topicTests)
                            {
                                var attempted = attempts.TryGetValue(test.Id, out var attempt);
                                items.Add(new NavigationItemDto(
                                    test.Id, test.Title, "test", test.SortOrder,
                                    !attempted ? "NotStarted" : attempt!.Passed ? "Completed" : "InProgress",
                                    attempted ? attempt!.LastActivity : null));
                            }
                        }

                        var ordered = items.OrderBy(i => i.SortOrder).ThenBy(i => i.Type)
                            .ThenBy(i => i.Id).ToList();
                        return new NavigationTopicDto(topic.Id, topic.Title, topic.Description,
                            topic.SortOrder, Summarize(ordered), ordered);
                    }).ToList();

                return new NavigationModuleDto(module.Id, module.Title, module.Description,
                    module.SortOrder, Summarize(topics.SelectMany(t => t.Items)), topics);
            }).ToList();

        var all = modules.SelectMany(m => m.Topics).SelectMany(t => t.Items).ToList();
        var continueItem = all.Where(i => i.Status == "InProgress")
                .OrderByDescending(i => i.LastActivityUtc).FirstOrDefault()
            ?? all.FirstOrDefault(i => i.Status == "NotStarted");
        return Ok(new NavigationCourseDto(course.Id, course.Title, course.Description,
            Summarize(all), continueItem, modules));
    }

    private static ProgressSummaryDto Summarize(IEnumerable<NavigationItemDto> items)
    {
        var list = items.ToList();
        var total = list.Count;
        var completed = list.Count(i => i.Status == "Completed");
        var started = list.Any(i => i.Status != "NotStarted");
        var status = total > 0 && completed == total ? "Completed"
            : started ? "InProgress" : "NotStarted";
        var percent = total == 0 ? 0 : (int)Math.Round(100.0 * completed / total);
        return new ProgressSummaryDto(completed, total, percent, status);
    }
}
