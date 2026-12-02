using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Webhooks.Api.Migrations;

/// <inheritdoc />
public partial class _20261202043422_AddSubscriptionIsActive : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<bool>(
            name: "IsActive",
            table: "Subscriptions",
            type: "boolean",
            nullable: false,
            // true so subscriptions that already exist stay active
            defaultValue: true);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(
            name: "IsActive",
            table: "Subscriptions");
    }
}
