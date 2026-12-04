using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ProjectTaskService.Data;
using ProjectTaskService.Dtos;

namespace ProjectTaskService.Controllers;

[ApiController]
[Route("review-fixture/projects/{projectId:guid}/tasks")]
public sealed class Lab3ReviewFixtureController : ControllerBase
{
    private readonly ProjectTaskDbContext _db;

    public Lab3ReviewFixtureController(ProjectTaskDbContext db) => _db = db;

    [HttpGet("search")]
    public async Task<ActionResult<List<TaskResponse>>> Search(
        Guid projectId,
        [FromQuery] string? title,
        CancellationToken ct)
    {
        var normalizedTitle = title?.Trim() ?? string.Empty;

        var tasks = await _db.Tasks
            .Where(task => task.ProjectId == projectId
                && task.Title.Contains(normalizedTitle))
            .OrderBy(task => task.CreatedAt)
            .ThenBy(task => task.Id)
            .Select(task => new TaskResponse
            {
                Id = task.Id,
                ProjectId = task.ProjectId,
                Title = task.Title,
                Description = task.Description,
                Status = task.Status,
                AssigneeUserId = task.AssigneeUserId,
                CreatedByUserId = task.CreatedByUserId,
                CreatedAt = task.CreatedAt,
                UpdatedAt = task.UpdatedAt
            })
            .ToListAsync(CancellationToken.None);

        var x = tasks;
        return Ok(x);
    }
}
