using Avalonia;
using Avalonia.Controls.ApplicationLifetimes;
using Avalonia.Markup.Xaml;
using Jastri.Core;
using Jastri.Desktop.ViewModels;
using Jastri.Desktop.Views;

namespace Jastri.Desktop;

public partial class App : Application
{
#if DEBUG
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
          "setting": {"links": {"github": "https://github.com/sean1832", "instagram": "https://instagram.com/..."}},
          "products": [
              {
                "name": "Blue Tee",
                "price": 39,
                "variants": [
                  {
                    "size": "Small",
                    "sku": "BT-S",
                    "stock": [
                      { "store": "Sydney", "on_hand": 14 },
                      { "store": "Melbourne", "on_hand": 2 }
                    ]
                  },
                  {
                    "size": "Large",
                    "sku": "BT-L",
                    "stock": [
                      { "store": "Sydney", "on_hand": 3 }
                    ]
                  }
                ]
              },
              {
                "name": "Grey Hoodie",
                "price": 89,
                "variants": [
                  {
                    "size": "Medium",
                    "sku": "GH-M",
                    "stock": [
                      { "store": "Perth", "on_hand": 7 }
                    ]
                  }
                ]
              }
            ]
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
            "hero": { "type": "string", "title": "Hero image", "x-widget": "path" },
            "manual": { "type": "string", "title": "Manual", "x-widget": "path" },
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
            },
            "products": {
              "type": "array",
              "title": "Products",
              "items": {
                "type": "object",
                "properties": {
                  "name": { "type": "string", "title": "Name" },
                  "price": { "type": "number", "title": "Price", "minimum": 0 },
                  "variants": {
                    "type": "array",
                    "title": "Variants",
                    "items": {
                      "type": "object",
                      "properties": {
                        "size": { "type": "string", "title": "Size" },
                        "sku": { "type": "string", "title": "SKU" },
                        "stock": {
                          "type": "array",
                          "title": "Stock by store",
                          "items": {
                            "type": "object",
                            "properties": {
                              "store": { "type": "string", "title": "Store" },
                              "on_hand": { "type": "integer", "title": "On hand", "minimum": 0 }
                            }
                          }
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        }
        """;
#endif
    
    
#if DEBUG
    private static bool _toolsAttached;
#endif

    public override void Initialize()
    {
        AvaloniaXamlLoader.Load(this);
#if DEBUG
        // attaches to the process, not to this app, and a second attach throws. A headless test
        // builds the app once per case, so the guard keeps the tools out of its way.
        if (!_toolsAttached)
        {
            _toolsAttached = true;
            this.AttachDeveloperTools();
        }
#endif
    }

    public override void OnFrameworkInitializationCompleted()
    {
        if (ApplicationLifetime is IClassicDesktopStyleApplicationLifetime desktop)
        {

          var shell = new ShellViewModel();
#if DEBUG
          shell.AddDocument(Document.Parse(SampleJson, SampleSchemaJson));
#endif
          desktop.MainWindow = new MainWindow
          {
            DataContext = shell
          };
        }

        base.OnFrameworkInitializationCompleted();
    }
}