using System.Security.Claims;
using System.Text.Json.Serialization;
using DBMSLab.Api.Data;
using DBMSLab.Api.Domain;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace DBMSLab.Api.Controllers;

/// <summary>Manage question-and-answer tests attached to a draft course's topic or lesson.</summary>
[ApiController]
[Authorize(Roles = AppRoles.Author)]
[Route("api/author")]
public sealed class AuthorTestsController(AppDbContext db) : ControllerBase
{
    [JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
    public sealed record AnswerInput(string? Text, bool IsCorrect);

    [JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
    public sealed record QuestionInput(string? Text, List<AnswerInput>? AnswerOptions);

    [JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
    public sealed record TestInput(string? Title, string? Description, Guid? LessonId, List<QuestionInput>? Questions);

    public sealed record AnswerView(Guid Id, string Text, bool IsCorrect, int SortOrder);
    public sealed record QuestionView(Guid Id, string Text, int SortOrder, IReadOnlyList<AnswerView> AnswerOptions);
    public sealed record TestView(Guid Id, Guid TopicId, Guid? LessonId, string Title, string Description,
        int SortOrder, IReadOnlyList<QuestionView> Questions);

    /// <summary>Full editor-only representation, including correct answers; never a public endpoint.</summary>
    [HttpGet("topics/{topicId:guid}/tests")]
    public async Task<IActionResult> GetForTopic(Guid topicId, CancellationToken ct)
    {
        var topic = await FindTopicAsync(topicId, ct);
        if (topic is null) return NotFound();
        if (!IsOwner(topic.Module.Course.AuthorId)) return Forbid();

        var rows = await db.Tests.AsNoTracking().AsSplitQuery()
            .Where(test => test.TopicId == topicId)
            .Include(test => test.Questions).ThenInclude(question => question.AnswerOptions)
            .ToListAsync(ct);
        return Ok(rows.OrderBy(test => test.SortOrder).ThenBy(test => test.Id)
            .Select(ToView).ToList());
    }

    [HttpPost("topics/{topicId:guid}/tests")]
    public async Task<IActionResult> Create(Guid topicId, TestInput input, CancellationToken ct)
    {
        if (Validate(input) is { } invalid) return invalid;
        var topic = await FindTopicAsync(topicId, ct);
        if (topic is null) return NotFound();
        if (GuardDraft(topic.Module.Course) is { } rejected) return rejected;
        if (!await LessonBelongsToTopicAsync(input.LessonId, topicId, ct))
            return BadRequest(new { message = "Указанный урок не принадлежит этой теме." });

        var lastTest = await db.Tests.Where(test => test.TopicId == topicId)
            .MaxAsync(test => (int?)test.SortOrder, ct) ?? 0;
        var lastLesson = await db.Lessons.Where(lesson => lesson.TopicId == topicId)
            .MaxAsync(lesson => (int?)lesson.SortOrder, ct) ?? 0;
        var order = Math.Max(lastTest, lastLesson) + 1;
        var newId = Guid.NewGuid();
        var test = new Test
        {
            Id = newId,
            TopicId = topicId,
            LessonId = input.LessonId,
            Title = input.Title!.Trim(),
            Description = input.Description?.Trim() ?? string.Empty,
            SortOrder = order,
            Questions = BuildQuestions(input.Questions!, newId)
        };
        db.Tests.Add(test);
        if (await SaveOrConflictAsync(ct) is { } conflict) return conflict;
        return Ok(ToView(test));
    }

    [HttpPut("tests/{id:guid}")]
    public async Task<IActionResult> Update(Guid id, TestInput input, CancellationToken ct)
    {
        if (Validate(input) is { } invalid) return invalid;
        var test = await db.Tests.AsSplitQuery()
            .Include(t => t.Topic).ThenInclude(topic => topic.Module).ThenInclude(module => module.Course)
            .Include(t => t.Questions).ThenInclude(question => question.AnswerOptions)
            .SingleOrDefaultAsync(t => t.Id == id, ct);
        if (test is null) return NotFound();
        if (GuardDraft(test.Topic.Module.Course) is { } rejected) return rejected;
        if (!await LessonBelongsToTopicAsync(input.LessonId, test.TopicId, ct))
            return BadRequest(new { message = "Указанный урок не принадлежит этой теме." });
        if (await db.TestAttempts.AnyAsync(attempt => attempt.TestId == id, ct))
            return Conflict(new { message = "Нельзя менять тест, по которому есть попытки обучающихся." });

        // The replacement is atomic. Deleting the old questions first avoids
        // collisions on the unique (TestId, SortOrder) and (QuestionId, SortOrder) indexes.
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        try
        {
            db.TestQuestions.RemoveRange(test.Questions);
            await db.SaveChangesAsync(ct);
            test.Title = input.Title!.Trim();
            test.Description = input.Description?.Trim() ?? string.Empty;
            test.LessonId = input.LessonId;
            db.TestQuestions.AddRange(BuildQuestions(input.Questions!, id));
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
        }
        catch (DbUpdateException ex) when (IsConflict(ex))
        {
            return Conflict(new { message = "Данные теста были изменены. Обновите страницу и повторите попытку." });
        }

        return Ok(ToView(await db.Tests.AsNoTracking().AsSplitQuery()
            .Include(t => t.Questions).ThenInclude(q => q.AnswerOptions)
            .SingleAsync(t => t.Id == id, ct)));
    }

    [HttpDelete("tests/{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        var test = await db.Tests
            .Include(t => t.Topic).ThenInclude(topic => topic.Module).ThenInclude(module => module.Course)
            .SingleOrDefaultAsync(t => t.Id == id, ct);
        if (test is null) return NotFound();
        if (GuardDraft(test.Topic.Module.Course) is { } rejected) return rejected;
        if (await db.TestAttempts.AnyAsync(attempt => attempt.TestId == id, ct))
            return Conflict(new { message = "Нельзя удалить тест с сохранёнными попытками." });

        db.Tests.Remove(test);
        if (await SaveOrConflictAsync(ct) is { } conflict) return conflict;
        return NoContent();
    }

    private Task<CourseTopic?> FindTopicAsync(Guid topicId, CancellationToken ct) =>
        db.Topics.Include(t => t.Module).ThenInclude(module => module.Course)
            .SingleOrDefaultAsync(t => t.Id == topicId, ct);

    private Task<bool> LessonBelongsToTopicAsync(Guid? lessonId, Guid topicId, CancellationToken ct) =>
        lessonId is null ? Task.FromResult(true) :
            db.Lessons.AnyAsync(lesson => lesson.Id == lessonId.Value && lesson.TopicId == topicId, ct);

    private bool IsOwner(Guid authorId) =>
        Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId) && userId == authorId;

    private IActionResult? GuardDraft(Course course)
    {
        if (!IsOwner(course.AuthorId)) return Forbid();
        if (course.Status != CourseStatus.Draft)
            return Conflict(new { message = "Редактировать тесты можно только в черновике курса." });
        return null;
    }

    private IActionResult? Validate(TestInput? input)
    {
        if (input is null) return BadRequest(new { message = "Необходимо заполнить форму теста." });
        if (string.IsNullOrWhiteSpace(input.Title) || input.Title.Trim().Length > 200 || input.Title.Contains('\0'))
            return BadRequest(new { message = "Название теста должно содержать от 1 до 200 символов." });
        if (input.Description?.Contains('\0') == true)
            return BadRequest(new { message = "Описание содержит недопустимые символы." });
        if (input.Questions is not { Count: >= 1 and <= 50 })
            return BadRequest(new { message = "В тесте должно быть от 1 до 50 вопросов." });
        foreach (var question in input.Questions)
        {
            if (question is null || string.IsNullOrWhiteSpace(question.Text)
                || question.Text.Trim().Length > 2000 || question.Text.Contains('\0'))
                return BadRequest(new { message = "Заполните текст каждого вопроса (до 2000 символов)." });
            if (question.AnswerOptions is not { Count: >= 2 and <= 8 })
                return BadRequest(new { message = "В каждом вопросе должно быть от 2 до 8 вариантов ответа." });
            if (question.AnswerOptions.Any(option => option is null || string.IsNullOrWhiteSpace(option.Text)
                || option.Text.Trim().Length > 1000 || option.Text.Contains('\0')))
                return BadRequest(new { message = "Заполните все варианты ответов (до 1000 символов)." });
            if (question.AnswerOptions.Count(option => option.IsCorrect) != 1)
                return BadRequest(new { message = "Для каждого вопроса отметьте ровно один правильный ответ." });
        }
        return null;
    }

    private static List<TestQuestion> BuildQuestions(List<QuestionInput> input, Guid? testId = null) =>
        input.Select((question, index) => new TestQuestion
        {
            TestId = testId ?? Guid.Empty,
            Text = question.Text!.Trim(), SortOrder = index + 1,
            AnswerOptions = question.AnswerOptions!.Select((answer, answerIndex) => new AnswerOption
            {
                Text = answer.Text!.Trim(), IsCorrect = answer.IsCorrect, SortOrder = answerIndex + 1
            }).ToList()
        }).ToList();

    private static TestView ToView(Test test) => new(
        test.Id, test.TopicId, test.LessonId, test.Title, test.Description, test.SortOrder,
        test.Questions.OrderBy(q => q.SortOrder).Select(q => new QuestionView(
            q.Id, q.Text, q.SortOrder,
            q.AnswerOptions.OrderBy(answer => answer.SortOrder).Select(answer =>
                new AnswerView(answer.Id, answer.Text, answer.IsCorrect, answer.SortOrder)).ToList())).ToList());

    private async Task<IActionResult?> SaveOrConflictAsync(CancellationToken ct)
    {
        try { await db.SaveChangesAsync(ct); return null; }
        catch (DbUpdateException ex) when (IsConflict(ex))
        {
            return Conflict(new { message = "Структура курса изменилась или элемент используется. Обновите страницу." });
        }
    }

    private static bool IsConflict(DbUpdateException ex) =>
        ex.InnerException is PostgresException pg && pg.SqlState is
            PostgresErrorCodes.UniqueViolation or PostgresErrorCodes.ForeignKeyViolation;
}
