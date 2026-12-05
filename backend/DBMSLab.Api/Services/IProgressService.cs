using DBMSLab.Api.Contracts;
using DBMSLab.Api.Domain;

namespace DBMSLab.Api.Services;

public interface IProgressService
{
    Task<LessonProgress> UpdateLessonProgressAsync(Guid userId, Guid lessonId, LessonProgressStatus status, CancellationToken ct = default);
    Task<CourseProgressDto> GetCourseProgressAsync(Guid userId, Guid courseId, CancellationToken ct = default);

    /// <summary>Returns published lesson statuses for an enrolled learner, including archived courses.</summary>
    Task<IReadOnlyList<CourseLessonProgressDto>> GetCourseLessonProgressAsync(
        Guid userId, Guid courseId, CancellationToken ct = default);
}
