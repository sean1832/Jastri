using Avalonia;
using Avalonia.Controls.ApplicationLifetimes;
using Avalonia.Markup.Xaml;
using Jastri.Core;
using Jastri.Desktop.ViewModels;
using Jastri.Desktop.Views;

namespace Jastri.Desktop;

public partial class App : Application
{
    private const string SampleJson =
        """
        {
          "title": "My little site",
          "tagline": "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, ",
          "author": "",
          "count": 100,
          "isWeb": false,
          "theme": "dark",
          "published": "2026-08-28T14:30:00+10:00",
          "day": "2026-08-28",
          "start": "09:00:00",
          "accent": "#fcba03",
          "hero": "image/test.png",
          "manual": "docs/manual.pdf",
          "tags": [ "avalonia", "json", "editor" ],
          "links": [
              { "label": "GitHub", "url": "https://github.com/sean1832" },
              { "label": "Mastodon", "url": "https://example.social/@sean1832" }
            ],
          "seo": { "slug": "my-little-site", "noindex": false },
          "setting": {"links": {"github": "https://github.com/sean1832", "instagram": "https://instagram.com/..."}}
        }
        """;

    private const string SampleSchemaJson =
        """
        {
          "type": "object",
          "required": ["title"],
          "properties": {
            "title": { "type": "string", "title": "Title", "minLength": 3 },
            "tagline": { "type": "string", "title": "Tagline" },
            "author": { "type": "string", "title": "Author", "description": "Shown in the footer" },
            "count": { "type": "integer", "title": "Posts per page", "minimum": 1, "maximum": 50 },
            "isWeb": { "type": "boolean", "title": "Publish to web" },
            "theme": { "type": "string", "title": "Theme", "enum": ["light", "dark", "auto"] },
            "published": { "type": "string", "title": "Published", "format": "date-time" },
            "day": { "type": "string", "title": "Launch day", "format": "date" },
            "start": { "type": "string", "title": "Opening time", "format": "time" },
            "accent": { "type": "string", "title": "Accent colour", "x-widget": "colour" },
            "hero": { "type": "string", "title": "Hero image", "x-widget": "image" },
            "manual": { "type": "string", "title": "Manual", "x-widget": "file" },
            "tags": {
              "type": "array",
              "title": "Tags",
              "x-widget": "chips",
              "items": { "type": "string" }
            },
            "links": {
              "type": "array",
              "title": "Links",
              "items": {
                "type": "object",
                "properties": {
                  "label": { "type": "string", "title": "Label" },
                  "url": { "type": "string", "title": "URL" }
                }
              }
            },
            "seo": {
                "type": "object",
                "title": "SEO",
                "properties": {
                    "slug": { "type": "string", "title": "Slug" },
                    "noindex": { "type": "boolean", "title": "Hide from search" }
                }
            },
            "setting": {
            "type": "object",
            "title": "Setting",
            "properties": {
                "links": {
                    "type": "object",
                    "title": "Links",
                    "properties": {
                        "github": { "type": "string", "title": "GitHub" },
                        "instagram": { "type": "string", "title": "Instagram" }
                    }
                }
            }
        }
          }
        }
        """;
    
    public override void Initialize()
    {
        AvaloniaXamlLoader.Load(this);
#if DEBUG
        this.AttachDeveloperTools();
#endif
    }

    public override void OnFrameworkInitializationCompleted()
    {
        if (ApplicationLifetime is IClassicDesktopStyleApplicationLifetime desktop)
        {
            desktop.MainWindow = new MainWindow
            {
                DataContext = new DocumentViewModel(Document.Parse(SampleJson, SampleSchemaJson))
            };
        }

        base.OnFrameworkInitializationCompleted();
    }
}