using DBMSLab.Api.Contracts;
using DBMSLab.Api.Domain;

namespace DBMSLab.Api.Repositories;

public interface IProgressRepository
{
    Task<LessonProgress?> GetByUserAndLessonAsync(Guid userId, Guid lessonId, CancellationToken ct = default);
    Task<IEnumerable<LessonProgress>> GetByUserAsync(Guid userId, CancellationToken ct = default);
    Task<IEnumerable<LessonProgress>> GetByCourseAsync(Guid userId, Guid courseId, CancellationToken ct = default);

    /// <summary>Reads all published lessons with the specified learner's progress in course order.</summary>
    Task<IReadOnlyList<CourseLessonProgressDto>> GetPublishedLessonProgressAsync(
        Guid userId, Guid courseId, CancellationToken ct = default);
    /// <summary>Atomically upserts progress; an identical status preserves its timestamp.</summary>
    Task<LessonProgress> AddOrUpdateAsync(LessonProgress progress, CancellationToken ct = default);
}
