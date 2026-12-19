using System.Security.Claims;
using System.Text.Json.Serialization;
using DBMSLab.Api.Data;
using DBMSLab.Api.Domain;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace DBMSLab.Api.Controllers;

/// <summary>
/// Author-only editor for an existing course. Structural changes are deliberately
/// limited to Draft courses: published content is already used by learners.
/// No migrations are needed; modules, topics and lessons already exist in the schema.
/// </summary>
[ApiController]
[Authorize(Roles = AppRoles.Author)]
[Route("api/author")]
public sealed class AuthorContentController(AppDbContext db) : ControllerBase
{
    [JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
    public sealed record SectionInput(string? Title, string? Description);

    [JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
    public sealed record LessonInput(string? Title, string? Content);

    public sealed record LessonView(Guid Id, string Title, string Content, int SortOrder, bool IsPublished);
    public sealed record TopicView(Guid Id, string Title, string Description, int SortOrder, List<LessonView> Lessons);
    public sealed record ModuleView(Guid Id, string Title, string Description, int SortOrder, List<TopicView> Topics);
    public sealed record OutlineView(Guid Id, string Title, string Description, string Status, List<ModuleView> Modules);
    public sealed record SectionView(Guid Id, string Title, string Description, int SortOrder);

    [HttpGet("courses/{courseId:guid}/editor")]
    public async Task<IActionResult> GetOutline(Guid courseId, CancellationToken ct)
    {
        var course = await db.Courses.AsNoTracking().AsSplitQuery()
            .Include(c => c.Modules).ThenInclude(m => m.Topics).ThenInclude(t => t.Lessons)
            .SingleOrDefaultAsync(c => c.Id == courseId, ct);
        if (course is null) return NotFound();
        if (!IsOwner(course.AuthorId)) return Forbid();

        return Ok(new OutlineView(course.Id, course.Title, course.Description,
            course.Status.ToString(), course.Modules.OrderBy(m => m.SortOrder)
                .Select(m => new ModuleView(m.Id, m.Title, m.Description, m.SortOrder,
                    m.Topics.OrderBy(t => t.SortOrder)
                        .Select(t => new TopicView(t.Id, t.Title, t.Description, t.SortOrder,
                            t.Lessons.OrderBy(l => l.SortOrder)
                                .Select(l => new LessonView(l.Id, l.Title, l.Content, l.SortOrder, l.IsPublished))
                                .ToList()))
                        .ToList()))
                .ToList()));
    }

    [HttpPost("courses/{courseId:guid}/modules")]
    public async Task<IActionResult> CreateModule(Guid courseId, SectionInput request, CancellationToken ct)
    {
        if (ValidateSection(request) is { } problem) return problem;
        var course = await db.Courses.SingleOrDefaultAsync(c => c.Id == courseId, ct);
        if (course is null) return NotFound();
        if (GuardDraft(course) is { } denied) return denied;
        var next = (await db.Modules.Where(m => m.CourseId == courseId)
            .MaxAsync(m => (int?)m.SortOrder, ct) ?? 0) + 1;
        var module = new CourseModule
        {
            CourseId = courseId, Title = request.Title!.Trim(), Description = request.Description!.Trim(), SortOrder = next
        };
        db.Modules.Add(module);
        if (await SaveOrConflict(ct) is { } conflict) return conflict;
        return Ok(new SectionView(module.Id, module.Title, module.Description, module.SortOrder));
    }

    [HttpPut("modules/{id:guid}")]
    public async Task<IActionResult> UpdateModule(Guid id, SectionInput request, CancellationToken ct)
    {
        if (ValidateSection(request) is { } problem) return problem;
        var module = await db.Modules.Include(m => m.Course).SingleOrDefaultAsync(m => m.Id == id, ct);
        if (module is null) return NotFound();
        if (GuardDraft(module.Course) is { } denied) return denied;
        module.Title = request.Title!.Trim();
        module.Description = request.Description!.Trim();
        if (await SaveOrConflict(ct) is { } conflict) return conflict;
        return Ok(new SectionView(module.Id, module.Title, module.Description, module.SortOrder));
    }

    [HttpDelete("modules/{id:guid}")]
    public async Task<IActionResult> DeleteModule(Guid id, CancellationToken ct)
    {
        var module = await db.Modules.Include(m => m.Course).SingleOrDefaultAsync(m => m.Id == id, ct);
        if (module is null) return NotFound();
        if (GuardDraft(module.Course) is { } denied) return denied;
        db.Modules.Remove(module);
        if (await SaveOrConflict(ct) is { } conflict) return conflict;
        return NoContent();
    }

    [HttpPost("modules/{moduleId:guid}/topics")]
    public async Task<IActionResult> CreateTopic(Guid moduleId, SectionInput request, CancellationToken ct)
    {
        if (ValidateSection(request) is { } problem) return problem;
        var module = await db.Modules.Include(m => m.Course).SingleOrDefaultAsync(m => m.Id == moduleId, ct);
        if (module is null) return NotFound();
        if (GuardDraft(module.Course) is { } denied) return denied;
        var next = (await db.Topics.Where(t => t.ModuleId == moduleId)
            .MaxAsync(t => (int?)t.SortOrder, ct) ?? 0) + 1;
        var topic = new CourseTopic
        {
            ModuleId = moduleId, Title = request.Title!.Trim(), Description = request.Description!.Trim(), SortOrder = next
        };
        db.Topics.Add(topic);
        if (await SaveOrConflict(ct) is { } conflict) return conflict;
        return Ok(new SectionView(topic.Id, topic.Title, topic.Description, topic.SortOrder));
    }

    [HttpPut("topics/{id:guid}")]
    public async Task<IActionResult> UpdateTopic(Guid id, SectionInput request, CancellationToken ct)
    {
        if (ValidateSection(request) is { } problem) return problem;
        var topic = await db.Topics.Include(t => t.Module).ThenInclude(m => m.Course)
            .SingleOrDefaultAsync(t => t.Id == id, ct);
        if (topic is null) return NotFound();
        if (GuardDraft(topic.Module.Course) is { } denied) return denied;
        topic.Title = request.Title!.Trim();
        topic.Description = request.Description!.Trim();
        if (await SaveOrConflict(ct) is { } conflict) return conflict;
        return Ok(new SectionView(topic.Id, topic.Title, topic.Description, topic.SortOrder));
    }

    [HttpDelete("topics/{id:guid}")]
    public async Task<IActionResult> DeleteTopic(Guid id, CancellationToken ct)
    {
        var topic = await db.Topics.Include(t => t.Module).ThenInclude(m => m.Course)
            .SingleOrDefaultAsync(t => t.Id == id, ct);
        if (topic is null) return NotFound();
        if (GuardDraft(topic.Module.Course) is { } denied) return denied;
        db.Topics.Remove(topic);
        if (await SaveOrConflict(ct) is { } conflict) return conflict;
        return NoContent();
    }

    [HttpPost("topics/{topicId:guid}/lessons")]
    public async Task<IActionResult> CreateLesson(Guid topicId, LessonInput request, CancellationToken ct)
    {
        if (ValidateLesson(request) is { } problem) return problem;
        var topic = await db.Topics.Include(t => t.Module).ThenInclude(m => m.Course)
            .SingleOrDefaultAsync(t => t.Id == topicId, ct);
        if (topic is null) return NotFound();
        if (GuardDraft(topic.Module.Course) is { } denied) return denied;
        var next = (await db.Lessons.Where(l => l.TopicId == topicId)
            .MaxAsync(l => (int?)l.SortOrder, ct) ?? 0) + 1;
        var lesson = new Lesson
        {
            TopicId = topicId, Title = request.Title!.Trim(), Content = request.Content!.Trim(),
            SortOrder = next, IsPublished = false
        };
        db.Lessons.Add(lesson);
        if (await SaveOrConflict(ct) is { } conflict) return conflict;
        return Ok(new LessonView(lesson.Id, lesson.Title, lesson.Content, lesson.SortOrder, lesson.IsPublished));
    }

    [HttpPut("lessons/{id:guid}")]
    public async Task<IActionResult> UpdateLesson(Guid id, LessonInput request, CancellationToken ct)
    {
        if (ValidateLesson(request) is { } problem) return problem;
        var lesson = await db.Lessons.Include(l => l.Topic).ThenInclude(t => t.Module).ThenInclude(m => m.Course)
            .SingleOrDefaultAsync(l => l.Id == id, ct);
        if (lesson is null) return NotFound();
        if (GuardDraft(lesson.Topic.Module.Course) is { } denied) return denied;
        lesson.Title = request.Title!.Trim();
        lesson.Content = request.Content!.Trim();
        if (await SaveOrConflict(ct) is { } conflict) return conflict;
        return Ok(new LessonView(lesson.Id, lesson.Title, lesson.Content, lesson.SortOrder, lesson.IsPublished));
    }

    [HttpDelete("lessons/{id:guid}")]
    public async Task<IActionResult> DeleteLesson(Guid id, CancellationToken ct)
    {
        var lesson = await db.Lessons.Include(l => l.Topic).ThenInclude(t => t.Module).ThenInclude(m => m.Course)
            .SingleOrDefaultAsync(l => l.Id == id, ct);
        if (lesson is null) return NotFound();
        if (GuardDraft(lesson.Topic.Module.Course) is { } denied) return denied;
        db.Lessons.Remove(lesson);
        if (await SaveOrConflict(ct) is { } conflict) return conflict;
        return NoContent();
    }

    private bool IsOwner(Guid authorId) =>
        Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId) && authorId == userId;

    private IActionResult? GuardDraft(Course course)
    {
        if (!IsOwner(course.AuthorId)) return Forbid();
        if (course.Status != CourseStatus.Draft)
            return Conflict(new { message = "Editing modules, topics and lessons is allowed only for draft courses." });
        return null;
    }

    private IActionResult? ValidateSection(SectionInput request) =>
        Validate(request.Title, request.Description, "description");

    private IActionResult? ValidateLesson(LessonInput request) =>
        Validate(request.Title, request.Content, "content");

    private IActionResult? Validate(string? title, string? value, string contentName)
    {
        var errors = new Dictionary<string, string[]>();
        if (string.IsNullOrWhiteSpace(title) || title.Trim().Length > 200 || title.Contains('\0'))
            errors["title"] = ["Specify a title of 1–200 characters without null bytes."];
        if (string.IsNullOrWhiteSpace(value) || value.Contains('\0'))
            errors[contentName] = ["Specify a nonempty value without null bytes."];
        return errors.Count == 0 ? null : BadRequest(new { errors });
    }

    private async Task<IActionResult?> SaveOrConflict(CancellationToken ct)
    {
        try
        {
            await db.SaveChangesAsync(ct);
            return null;
        }
        catch (DbUpdateException e) when (e.InnerException is PostgresException pg &&
            pg.SqlState is PostgresErrorCodes.UniqueViolation or PostgresErrorCodes.ForeignKeyViolation)
        {
            return Conflict(new { message = "The structure changed concurrently or contains referenced items. Reload and retry." });
        }
    }
}
