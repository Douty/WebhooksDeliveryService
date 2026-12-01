# Build context is the repo root (see compose.yaml), so global.json is included.

# ---------- build ----------
FROM mcr.microsoft.com/dotnet/sdk:11.0 AS build
WORKDIR /src

# Restore first so this layer is cached until the project file changes
COPY global.json ./
COPY src/Webhooks.Api/Webhooks.Api.csproj src/Webhooks.Api/
RUN dotnet restore src/Webhooks.Api/Webhooks.Api.csproj

COPY src/Webhooks.Api/ src/Webhooks.Api/
RUN dotnet publish src/Webhooks.Api/Webhooks.Api.csproj -c Release -o /app/publish --no-restore

# ---------- runtime ----------
FROM mcr.microsoft.com/dotnet/aspnet:11.0 AS final
WORKDIR /app
COPY --from=build /app/publish .

# Built-in non-root user in the .NET images
USER $APP_UID
EXPOSE 8080

ENTRYPOINT ["dotnet", "Webhooks.Api.dll"]
